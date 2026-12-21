import { afterAll, beforeAll, expect, it } from 'vitest'
import { startServer } from './server.js'

let server: { port: number; close: () => Promise<void> } | undefined

beforeAll(async () => {
  server = await startServer(0)
})

afterAll(async () => {
  await server?.close()
})

it('GET /health отвечает 200 и статусом ok', async () => {
  const response = await fetch(`http://127.0.0.1:${server!.port}/health`)

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})
