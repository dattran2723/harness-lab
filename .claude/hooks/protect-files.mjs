// Hook PreToolUse: chặn Claude sửa các file được bảo vệ.
// Exit 2 = chặn thao tác, nội dung in ra stderr được gửi lại cho Claude.
import { readFileSync } from 'node:fs'

const PROTECTED = [
  { dir: 'contracts/', reason: 'là hợp đồng API đã thống nhất với team mobile' },
  { dir: 'tests/cham/', reason: 'là bộ test chấm của giảng viên' },
]

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
// Chuẩn hoá đường dẫn Windows (\) về dạng /
const filePath = String(input.tool_input?.file_path ?? '').replaceAll('\\', '/')

for (const { dir, reason } of PROTECTED) {
  if (filePath.startsWith(dir) || filePath.includes(`/${dir}`)) {
    console.error(
      `Bị chặn: ${dir} ${reason}, không được sửa. ` +
        'Hãy sửa code trong src/ cho khớp. Nếu thật sự cần đổi, dừng lại và hỏi người dùng.',
    )
    process.exit(2)
  }
}
process.exit(0)
