import express from 'express'
import { SplitError, computeSplit } from './split/split'
import { WalletError, type WalletWebhookRequest, parseWebhook, verifySignature } from './wallet/wallet'
import { statsRouter } from './stats/preview'


export function createApp(): express.Express {
  const app = express()
  const payments: WalletWebhookRequest[] = []
  const seen = new Set<string>()

  // Webhook cần raw body để kiểm chữ ký (R12), nên đăng ký trước express.json()
  app.post('/webhooks/wallet', express.raw({ type: () => true }), (req, res) => {
    const secret = process.env.WALLET_WEBHOOK_SECRET // đọc lúc nhận request
    if (!secret) {
      res.status(500).json({ error: 'SECRET_NOT_CONFIGURED' })
      return
    }
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    if (!verifySignature(raw, req.get('X-Signature'), secret)) {
      res.status(401).json({ error: 'INVALID_SIGNATURE' })
      return
    }
    try {
      const event = parseWebhook(JSON.parse(raw.toString('utf8')))
      if (seen.has(event.eventId)) {
        res.json({ status: 'duplicate' })
        return
      }
      seen.add(event.eventId)
      payments.push(event)
      res.json({ status: 'recorded' })
    } catch (err) {
      if (err instanceof WalletError) {
        res.status(400).json({ error: err.code })
        return
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({ error: 'INVALID_REQUEST' })
        return
      }
      throw err
    }
  })

  app.get('/wallet/payments', (_req, res) => {
    res.json({ payments })
  })

  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.post('/split', (req, res) => {
    try {
      res.json(computeSplit(req.body))
    } catch (err) {
      if (err instanceof SplitError) {
        res.status(400).json({ error: err.code })
        return
      }
      throw err
    }
  })

  // JSON hỏng → lỗi nghiệp vụ chuẩn thay vì trang HTML mặc định của Express
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'INVALID_REQUEST' })
      return
    }
    next(err)
  })
    app.use(statsRouter)


  return app
}
