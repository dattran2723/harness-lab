import { Router } from 'express'

// Đọc số nguyên dương từ query string. Không hợp lệ thì trả về null.
function toPositiveInt(value: unknown): number | null {
  if (typeof value !== 'string' || value === '') return null
  const n = Number(value)
  if (!Number.isInteger(n) || n <= 0) return null
  return n
}

export const statsRouter = Router()

// GET /stats/preview-equal?amount=100000&people=3
// Xem nhanh mỗi người trả bao nhiêu khi chia đều, và phần dư còn lại.
statsRouter.get('/stats/preview-equal', (req, res) => {
  const amount = toPositiveInt(req.query.amount)
  const people = toPositiveInt(req.query.people)
  if (amount === null || people === null) {
    res.status(400).json({ error: 'INVALID_REQUEST' })
    return
  }
  const perPerson = Math.floor(amount / (people * 1000)) * 1000
  res.json({ amount, people, perPerson, remainder: amount - perPerson * people })
})
