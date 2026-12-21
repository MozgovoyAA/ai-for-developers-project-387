import { describe, expect, it } from 'vitest'

import { assertMatchesOpenApi } from '../test/openapi.js'
import { bookingInput, meetingType, startTestServer } from '../test/support.js'

async function postBooking(baseUrl: string, body: unknown) {
  const response = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const parsed = await response.json()
  assertMatchesOpenApi('post', '/api/bookings', response.status, parsed)
  expect(response.status).toBe(201)
  return parsed.data as { id: string }
}

async function getUpcomingBookings(baseUrl: string) {
  const response = await fetch(`${baseUrl}/api/bookings/upcoming`)
  const parsed = await response.json()
  assertMatchesOpenApi('get', '/api/bookings/upcoming', response.status, parsed)
  return { status: response.status, body: parsed }
}

describe('GET /api/bookings/upcoming', () => {
  it('возвращает пустой список, когда предстоящих Бронирований нет', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T06:00:00Z' })

    const result = await getUpcomingBookings(baseUrl)

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ data: [] })
  })

  it('отфильтровывает Бронирования до now и ровно на now по серверному времени', async () => {
    const { baseUrl, setNow } = await startTestServer({ now: '2026-12-20T06:00:00Z' })

    await postBooking(baseUrl, bookingInput({ start: '2026-12-20T06:15:00Z' }))
    await postBooking(baseUrl, bookingInput({ start: '2026-12-20T07:00:00Z' }))
    const future = await postBooking(baseUrl, bookingInput({ start: '2026-12-20T08:00:00Z' }))

    setNow('2026-12-20T07:00:00Z')
    const result = await getUpcomingBookings(baseUrl)

    expect(result.status).toBe(200)
    expect(result.body.data.map((booking: { id: string }) => booking.id)).toEqual([future.id])
    expect(result.body.data[0].start).toBe('2026-12-20T08:00:00Z')
  })

  it('сортирует Бронирования по start по возрастанию независимо от Типов встреч и времени создания', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T06:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'strategy-session',
          name: 'Стратегическая сессия',
          description: 'Глубокая работа над задачами',
          durationMinutes: 540,
        }),
      ],
    })

    const late = await postBooking(
      baseUrl,
      bookingInput({ meetingTypeId: 'intro-call', start: '2026-12-22T06:00:00Z' }),
    )
    const earliest = await postBooking(baseUrl, bookingInput({ start: '2026-12-20T09:00:00Z' }))
    const middle = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'strategy-session',
        start: '2026-12-21T06:00:00Z',
      }),
    )

    const result = await getUpcomingBookings(baseUrl)

    expect(result.status).toBe(200)
    expect(result.body.data.map((booking: { id: string }) => booking.id)).toEqual([
      earliest.id,
      middle.id,
      late.id,
    ])
    expect(result.body.data.map((booking: { start: string }) => booking.start)).toEqual([
      '2026-12-20T09:00:00Z',
      '2026-12-21T06:00:00Z',
      '2026-12-22T06:00:00Z',
    ])
  })

  it('возвращает полный объект Типа встречи, данные Гостя и UTC-время без лишних полей', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:05Z',
      meetingTypes: [
        meetingType({
          id: 'strategy-session',
          name: 'Стратегическая сессия',
          description: 'Глубокая работа над задачами',
          durationMinutes: 540,
        }),
      ],
    })

    const created = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'strategy-session',
        start: '2026-12-21T06:00:00Z',
        guest: {
          name: '  Анна Петрова  ',
          email: '  anna.petrova@example.com  ',
        },
      }),
    )

    const result = await getUpcomingBookings(baseUrl)

    expect(result.status).toBe(200)
    expect(result.body).toEqual({
      data: [
        {
          id: created.id,
          meetingType: {
            id: 'strategy-session',
            name: 'Стратегическая сессия',
            description: 'Глубокая работа над задачами',
            durationMinutes: 540,
          },
          start: '2026-12-21T06:00:00Z',
          end: '2026-12-21T15:00:00Z',
          guest: {
            name: 'Анна Петрова',
            email: 'anna.petrova@example.com',
          },
          createdAt: '2026-12-20T09:00:05Z',
        },
      ],
    })
    expect(result.body.data[0]).not.toHaveProperty('meetingTypeId')
    expect(result.body.data[0]).not.toHaveProperty('updatedAt')
  })
})
