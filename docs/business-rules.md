# Quy tắc nghiệp vụ gốc – Chia tiền nhóm

Đây là bản gốc của mọi quy tắc M1–M4. Nhóm dùng file này để viết `docs/business-rules.md` ở Bước 2.

Quy ước chung:
- Tiền tính bằng **đồng (VND)**, là **số nguyên**.
- "Xếp tên A→Z" nghĩa là so sánh chuỗi mặc định của JavaScript (`a < b`, hay `names.sort()` không truyền hàm so sánh). Ví dụ: `"An" < "Binh" < "Chi"`. Chữ hoa đứng trước chữ thường.

## M1 – POST /split

### R1. Số tiền hợp lệ
- `amount` phải là kiểu number, là số nguyên và lớn hơn 0.
- Thiếu `amount`, không phải số, bằng 0, âm hoặc có phần thập phân → 400 `INVALID_AMOUNT`.

### R2. Thành viên
- `members` phải là mảng chuỗi khác rỗng, ít nhất 1 người, không trùng tên. Sai → 400 `INVALID_REQUEST`.
- `expenses` phải là mảng (được phép rỗng). Sai → 400 `INVALID_REQUEST`.
- `payer` và mọi người tham gia phải có trong `members`. Người tham gia là: `participants` (chia đều), các khoá của `shares` (chia tỷ lệ), các khoá của `exact` (chia chính xác).
- Có tên không thuộc `members` → 400 `UNKNOWN_MEMBER`.
- Người trả tiền **không bắt buộc** có trong danh sách tham gia.

### R3. Chia đều – làm tròn từng phần
- `split: "equal"`.
- Phần mỗi người = `amount ÷ số người tham gia`, **làm tròn XUỐNG tới bội số 1.000đ**.
- Ví dụ: 100.000đ chia 3 người → mỗi phần 33.000đ.

### R4. Chia đều – phần dư
- Phần dư = `amount − phần mỗi người × số người`.
- Toàn bộ phần dư cộng vào phần của **người trả tiền**, nếu người trả tiền có trong danh sách tham gia.
- Nếu người trả tiền không tham gia: cộng vào người tham gia có tên **đứng đầu khi xếp A→Z** (không phải người đứng đầu trong mảng).
- Ví dụ: Binh trả 100.000đ, chia đều An, Binh, Chi → An 33.000đ, Binh 34.000đ, Chi 33.000đ.

### R5. Chia đều – bỏ trống người tham gia
- Không gửi `participants`, hoặc gửi mảng rỗng `[]` → **tất cả `members`** cùng tham gia.
- `participants` có tên trùng nhau → 400 `INVALID_REQUEST`.

### R6. Chia theo tỷ lệ
- `split: "shares"`, kèm `shares`: object `{ tên: tỷ lệ }`, có ít nhất 1 người, mỗi tỷ lệ là số nguyên dương. Sai → 400 `INVALID_REQUEST`.
- Phần mỗi người = `amount × tỷ lệ ÷ tổng tỷ lệ`, **làm tròn XUỐNG tới bội số 1.000đ**.
- Phần dư cộng vào người có **tỷ lệ lớn nhất**. Nhiều người cùng lớn nhất → người có tên đứng đầu A→Z.
- Khác R4: ở đây người trả tiền **không** được ưu tiên nhận phần dư.

### R7. Chia chính xác
- `split: "exact"`, kèm `exact`: object `{ tên: số tiền }`, có ít nhất 1 người, mỗi số tiền là số nguyên ≥ 0. Sai → 400 `INVALID_REQUEST`.
- Giữ nguyên số tiền từng người, **không làm tròn**.
- Tổng các số tiền khác `amount` → 400 `EXACT_MISMATCH`.

### R8. Số dư (balances)
- Với mỗi thành viên: `số dư = tổng tiền người đó đã trả − tổng phần người đó phải chịu`.
- Số dư **dương** = được nhận lại. Số dư **âm** = phải trả thêm.
- `balances` có **đủ mọi thành viên** trong `members`, kể cả người có số dư 0.
- Tổng mọi số dư luôn bằng 0.

### R9. Danh sách chuyển tiền (transfers) – thuật toán tham lam xác định
Lặp lại cho tới khi mọi số dư bằng 0:
1. Chọn **người nợ**: người có số dư âm nhỏ nhất (nợ nhiều nhất). Bằng nhau → tên đứng đầu A→Z.
2. Chọn **người nhận**: người có số dư dương lớn nhất. Bằng nhau → tên đứng đầu A→Z.
3. Số tiền chuyển = `min(số nợ, số được nhận)`.
4. Thêm `{ "from": người nợ, "to": người nhận, "amount": số tiền chuyển }` vào **cuối** mảng.
5. Cập nhật số dư hai người rồi quay lại bước 1.

Người có số dư 0 không xuất hiện trong transfers. Không có khoản chi nào → `transfers: []`. Giữ nguyên thứ tự sinh ra, không sắp xếp lại.

### R10. Thứ tự kiểm lỗi
Trả về **lỗi đầu tiên** gặp phải, kiểm theo thứ tự:
1. `members`, `expenses` (R2) → `INVALID_REQUEST`.
2. Từng khoản chi, theo thứ tự trong mảng. Trong mỗi khoản:
   1. Hình dạng: `payer` là chuỗi, `split` là một trong `equal`/`shares`/`exact`, `participants`/`shares`/`exact` đúng kiểu (R5, R6, R7) → `INVALID_REQUEST`.
   2. Số tiền (R1) → `INVALID_AMOUNT`.
   3. Thành viên (R2) → `UNKNOWN_MEMBER`.
   4. Tổng chia chính xác (R7) → `EXACT_MISMATCH`.

## M2 – Webhook ví điện tử

Ví điện tử gọi webhook khi một thành viên đã chuyển tiền cho thành viên khác.

### R11. Endpoint
- `POST /webhooks/wallet`, body theo `WalletWebhookRequest` trong `contracts/api.ts`: `{ eventId, from, to, amount }`.
- `GET /wallet/payments` → 200 `{ "payments": [...] }`, theo thứ tự ghi nhận.
- Dữ liệu lưu trong bộ nhớ. Mỗi lần gọi `createApp()` là một kho mới, rỗng.

### R12. Chữ ký
- Header `X-Signature` = HMAC-SHA256 của **raw body** (đúng chuỗi byte nhận được), khoá là secret, mã hoá hex chữ thường.
- Secret lấy từ biến môi trường `WALLET_WEBHOOK_SECRET`, đọc **lúc nhận request** (không đọc một lần lúc khởi động).
- Không đọc, không in, không commit file `.env`. Không ghi secret vào log hay response.
- Thiếu header hoặc chữ ký sai → 401 `{ "error": "INVALID_SIGNATURE" }`.
- Kiểm chữ ký **trước** mọi kiểm tra khác về body.
- Chưa cấu hình secret (biến môi trường rỗng hoặc không có) → 500 `{ "error": "SECRET_NOT_CONFIGURED" }`.
- So sánh chữ ký bằng `crypto.timingSafeEqual`.

### R13. Nội dung webhook
- `eventId`, `from`, `to` là chuỗi khác rỗng; `from` khác `to`. Sai → 400 `INVALID_REQUEST`.
- `amount` theo R1. Sai → 400 `INVALID_AMOUNT`.

### R14. Chống ghi trùng
- `eventId` mới → ghi nhận, trả 200 `{ "status": "recorded" }`.
- `eventId` đã ghi nhận → **không ghi lần hai**, trả 200 `{ "status": "duplicate" }`.

## M3 – Khoản chi bằng ngoại tệ

### R15. Loại tiền
- Mỗi khoản chi có thể có thêm `currency`: `"VND"`, `"USD"` hoặc `"THB"`. Không gửi → `"VND"`.
- Giá trị khác, kể cả viết thường như `"usd"` → 400 `UNSUPPORTED_CURRENCY`.
- Kiểm `currency` **ngay sau** bước hình dạng, **trước** số tiền (R10).

### R16. Tỷ giá cố định
- 1 USD = 25.450đ. 1 THB = 715đ.

### R17. Số tiền ngoại tệ
- VND: giữ nguyên R1 (số nguyên).
- USD, THB: số > 0, **tối đa 2 chữ số thập phân**. Sai → 400 `INVALID_AMOUNT`.
- Các giá trị trong `exact` bằng ngoại tệ: số ≥ 0, tối đa 2 chữ số thập phân. Sai → 400 `INVALID_REQUEST`.

### R18. Quy đổi sang VND
- Đổi số tiền ra **cent** (số nguyên): `cent = số tiền × 100`, làm tròn tới số nguyên gần nhất.
- `tiền VND = cent × tỷ giá ÷ 100`, làm tròn tới 1đ gần nhất, **,5 làm tròn lên**.
- Phải tính qua cent để tránh sai số dấu phẩy động. Ví dụ: 19,99 USD = 508.746đ (nhân thẳng `19.99 * 25450` ra 508745,4999… và làm tròn sai thành 508.745đ).

### R19. Chia sau khi quy đổi
- Chia đều và chia tỷ lệ: quy đổi `amount` sang VND trước, rồi áp dụng R3–R6 trên số VND đó.

### R20. Chia chính xác bằng ngoại tệ
1. So tổng `exact` với `amount` **theo cent**. Lệch → `EXACT_MISMATCH`. Ví dụ `0.1 + 0.2` với `amount: 0.3` là khớp.
2. Quy đổi từng phần sang VND theo R18.
3. Tổng các phần sau quy đổi có thể lệch vài đồng so với `amount` đã quy đổi. Phần chênh lệch (có thể âm) cộng vào người có phần **lớn nhất theo ngoại tệ**. Bằng nhau → tên đứng đầu A→Z.

### R21. Kết quả
- `balances` và `transfers` luôn tính bằng VND, giữ nguyên R8, R9.

## M4 – Sửa tay (không qua Claude)

M4 không có quy tắc nghiệp vụ mới. Người dẫn đường tự dán đoạn code trong `m4-sua-tay.md` để thử CI gate.