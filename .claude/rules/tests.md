---
paths:
  - "tests/**/*.test.ts"
---

# Quy ước viết test

- Gọi API qua supertest với `createApp()`, không gọi thẳng vào hàm nội bộ trừ khi test hàm thuần.
- Mỗi dòng trong bảng ví dụ nghiệm thu của đề là 1 test. Tên test bắt đầu bằng mã quy tắc, ví dụ `R3: ô tô gửi 2 giờ 1 phút → 35.000đ`.
- Không sửa file trong `tests/cham/`. Đó là bộ test chấm của giảng viên.
- Không dùng giờ hệ thống trong test; truyền thời điểm cụ thể.
