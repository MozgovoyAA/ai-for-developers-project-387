import { existsSync } from 'node:fs'
import path from 'node:path'

import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'

import type { AppEnv } from './app-env.js'
import { createInMemoryBookingStore, type BookingStore } from './domain/bookings.js'
import { createInMemoryMeetingTypeStore, type MeetingTypeStore } from './domain/meeting-types.js'
import generatedApp from './generated/app.js'

export type AppDependencies = {
  store?: MeetingTypeStore
  bookings?: BookingStore
  now?: () => Date
  staticDir?: string | null
}

const defaultStaticDir = path.resolve(import.meta.dirname, '../../frontend/dist')

export function createApp(dependencies: AppDependencies = {}) {
  const store = dependencies.store ?? createInMemoryMeetingTypeStore()
  const bookings = dependencies.bookings ?? createInMemoryBookingStore()
  const now = dependencies.now ?? (() => new Date())
  const app = new Hono<AppEnv>()

  app.use('*', async (c, next) => {
    c.set('store', store)
    c.set('bookings', bookings)
    c.set('now', now)
    await next()
  })

  const staticDir = resolveStaticDir(dependencies.staticDir)
  if (staticDir) {
    const serveStaticFile = serveStatic({
      root: staticDir,
      rewriteRequestPath: (requestPath) =>
        requestPath.startsWith('/assets/') ? requestPath : '/index.html',
    })
    app.use('*', async (c, next) => {
      if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
        return next()
      }
      if (c.req.path === '/health' || c.req.path === '/api' || c.req.path.startsWith('/api/')) {
        return next()
      }
      return serveStaticFile(c, next)
    })
  }

  app.get('/health', (c) => c.json({ status: 'ok' }))
  app.route('/', generatedApp)

  app.notFound((c) => c.json({ code: 'NOT_FOUND', message: 'Маршрут не найден' }, 404))

  app.onError((error, c) => {
    console.error(error)
    return c.json({ code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' }, 500)
  })

  return app
}

function resolveStaticDir(staticDir: string | null | undefined) {
  if (staticDir === null) {
    return null
  }

  const directory = staticDir ?? defaultStaticDir
  return existsSync(path.join(directory, 'index.html')) ? directory : null
}

export default createApp()
