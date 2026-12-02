import express from 'express'
import { SplitError, computeSplit } from './split/split'

export function createApp(): express.Express {
  const app = express()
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

  return app
}
