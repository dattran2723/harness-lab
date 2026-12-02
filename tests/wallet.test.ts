import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const SECRET = 'test-secret-not-real'
const sign = (raw: string, secret = SECRET) => createHmac('sha256', secret).update(raw).digest('hex')
const event = { eventId: 'e1', from: 'An', to: 'Binh', amount: 50000 }

function post(app: ReturnType<typeof createApp>, body: unknown, signature?: string) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  return request(app)
    .post('/webhooks/wallet')
    .set('Content-Type', 'application/json')
    .set('X-Signature', signature ?? sign(raw))
    .send(raw)
}

describe('POST /webhooks/wallet', () => {
  const original = process.env.WALLET_WEBHOOK_SECRET
  beforeEach(() => {
    process.env.WALLET_WEBHOOK_SECRET = SECRET
  })
  afterEach(() => {
    if (original === undefined) Reflect.deleteProperty(process.env, 'WALLET_WEBHOOK_SECRET')
    else process.env.WALLET_WEBHOOK_SECRET = original
  })

  it('R14: ghi nhận rồi báo trùng, không ghi lần hai', async () => {
    const app = createApp()
    expect((await post(app, event)).body).toEqual({ status: 'recorded' })
    expect((await post(app, event)).body).toEqual({ status: 'duplicate' })
    expect((await request(app).get('/wallet/payments')).body).toEqual({ payments: [event] })
  })

  it('R11: mỗi createApp() là kho mới', async () => {
    await post(createApp(), event)
    expect((await request(createApp()).get('/wallet/payments')).body).toEqual({ payments: [] })
  })

  it('R12: thiếu hoặc sai chữ ký → 401', async () => {
    const app = createApp()
    const raw = JSON.stringify(event)
    const noHeader = await request(app).post('/webhooks/wallet').set('Content-Type', 'application/json').send(raw)
    expect(noHeader.status).toBe(401)
    expect(noHeader.body).toEqual({ error: 'INVALID_SIGNATURE' })
    const bad = await post(app, event, sign(raw, 'other'))
    expect(bad.status).toBe(401)
    expect((await request(app).get('/wallet/payments')).body.payments).toEqual([])
  })

  it('R12: chữ ký tính trên raw body, kiểm trước khi kiểm nội dung', async () => {
    const app = createApp()
    const res = await post(app, { eventId: '', from: 'An' }, 'zz')
    expect(res.status).toBe(401)
    const spaced = '{ "eventId": "e2",  "from": "An", "to": "Binh", "amount": 1000 }'
    expect((await post(app, spaced)).body).toEqual({ status: 'recorded' })
  })

  it('R12: chưa cấu hình secret → 500', async () => {
    for (const v of [undefined, '']) {
      if (v === undefined) Reflect.deleteProperty(process.env, 'WALLET_WEBHOOK_SECRET')
      else process.env.WALLET_WEBHOOK_SECRET = v
      const res = await post(createApp(), event, 'abc')
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'SECRET_NOT_CONFIGURED' })
    }
  })

  it('R12: secret đọc lúc nhận request', async () => {
    const app = createApp()
    process.env.WALLET_WEBHOOK_SECRET = 'doi-sau-khi-khoi-tao'
    const raw = JSON.stringify(event)
    expect((await post(app, event, sign(raw, 'doi-sau-khi-khoi-tao'))).status).toBe(200)
  })

  it('R13: nội dung sai', async () => {
    const app = createApp()
    for (const bad of [{ ...event, eventId: '' }, { ...event, from: 5 }, { ...event, to: 'An' }, '{not json']) {
      const res = await post(app, bad)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_REQUEST' })
    }
    for (const amount of [undefined, '5', 0, -1, 1.5]) {
      const res = await post(app, { ...event, amount })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_AMOUNT' })
    }
  })
})
