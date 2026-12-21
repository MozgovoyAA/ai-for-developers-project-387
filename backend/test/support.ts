import { afterEach } from 'vitest'

import { createApp } from '../src/app.js'
import { createInMemoryBookingStore } from '../src/domain/bookings.js'
import { createInMemoryMeetingTypeStore } from '../src/domain/meeting-types.js'
import type { TimeInterval } from '../src/domain/slots.js'
import type { MeetingType } from '../src/generated/models.js'
import { startServer } from '../src/server.js'
import { assertMatchesOpenApi } from './openapi.js'

type RunningServer = Awaited<ReturnType<typeof startServer>>

export type TestServerOptions = {
  now?: string
  meetingTypes?: MeetingType[]
  bookings?: TimeInterval[]
}

const servers: RunningServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
})

export async function startTestServer(options: TestServerOptions = {}) {
  const {
    now = '2026-12-20T09:00:00Z',
    meetingTypes = [meetingType()],
    bookings: seedBookings = [],
  } = options
  const store = createInMemoryMeetingTypeStore()
  for (const item of meetingTypes) {
    store.create(item)
  }

  let currentNow = now
  const bookings = createInMemoryBookingStore(seedBookings)
  const server = await startServer(
    0,
    createApp({
      store,
      bookings,
      now: () => new Date(currentNow),
    }),
  )
  servers.push(server)

  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    bookings,
    setNow(nextNow: string) {
      currentNow = nextNow
    },
  }
}

export function meetingType(overrides: Partial<MeetingType> = {}): MeetingType {
  return {
    id: 'intro-call',
    name: 'Знакомство',
    description: 'Короткий звонок для знакомства',
    durationMinutes: 30,
    ...overrides,
  }
}

export function bookingInput(overrides: Record<string, unknown> = {}) {
  return {
    meetingTypeId: 'intro-call',
    start: '2026-12-21T09:00:00Z',
    guest: {
      name: '  Анна Петрова  ',
      email: '  anna.petrova@example.com  ',
    },
    ...overrides,
  }
}

export async function getSlots(baseUrl: string, id: string) {
  const response = await fetch(`${baseUrl}/api/meeting-types/${id}/slots`)
  const parsed = await response.json()
  assertMatchesOpenApi('get', '/api/meeting-types/{id}/slots', response.status, parsed)
  return { status: response.status, body: parsed }
}
