// Hook Stop: Claude chỉ được dừng khi `npm run verify` pass.
// Exit 2 = không cho dừng, nội dung stderr được gửi lại cho Claude để sửa tiếp.
// Claude Code tự cho dừng sau 8 lần bị chặn liên tiếp, nên không lo lặp vô hạn.
import { spawnSync } from 'node:child_process'

const result = spawnSync('npm run verify', {
  cwd: process.env.CLAUDE_PROJECT_DIR ?? process.cwd(),
  shell: true,
  encoding: 'utf8',
})

if (result.status === 0) process.exit(0)

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().slice(-3000)
console.error(
  'Chưa được dừng: `npm run verify` đang FAIL. Đọc lỗi bên dưới, sửa code ' +
    '(không sửa test cho qua, không hạ ngưỡng coverage), rồi chạy lại `npm run verify`.\n\n' +
    output,
)
process.exit(2)
