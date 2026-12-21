import { describe, expect, it } from 'vitest'

import { getSlots, meetingType, startTestServer } from '../test/support.js'

describe('GET /api/meeting-types/{id}/slots', () => {
  it('возвращает контракт календаря с часовым поясом, границами окна и 14 днями', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [meetingType()],
    })

    const { status, body } = await getSlots(baseUrl, 'intro-call')

    expect(status).toBe(200)
    expect(body.data.timeZone).toBe('Europe/Moscow')
    expect(body.data.window).toEqual({
      startDate: '2026-12-20',
      endDateExclusive: '2027-01-03',
    })
    expect(body.data.days).toHaveLength(14)
    expect(body.data.days.map((day: { date: string }) => day.date)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])

    const today = body.data.days[0]
    expect(today.slots[0]).toEqual({
      start: '2026-12-20T09:15:00Z',
      end: '2026-12-20T09:45:00Z',
    })
    expect(today.slots.at(-1)).toEqual({
      start: '2026-12-20T14:30:00Z',
      end: '2026-12-20T15:00:00Z',
    })
    expect(body.data.days[1].slots[0]).toEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T06:30:00Z',
    })

    const utcPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
    for (const day of body.data.days) {
      expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      let previousStart = ''
      for (const slot of day.slots) {
        expect(slot.start).toMatch(utcPattern)
        expect(slot.end).toMatch(utcPattern)
        expect(new Date(slot.start) > new Date('2026-12-20T09:00:00Z')).toBe(true)
        expect(new Date(slot.end).getTime() - new Date(slot.start).getTime()).toBe(30 * 60 * 1000)
        expect(slot.start > previousStart).toBe(true)
        previousStart = slot.start
      }
    }
  })

  it('учитывает Бронирования и не прореживает потенциальные Слоты', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T00:00:00Z',
      meetingTypes: [meetingType()],
      bookings: [
        {
          start: new Date('2026-12-20T09:00:00Z'),
          end: new Date('2026-12-20T09:30:00Z'),
        },
      ],
    })

    const { body } = await getSlots(baseUrl, 'intro-call')
    const today = body.data.days[0]
    const starts = today.slots.map((slot: { start: string }) => slot.start)

    expect(today.slots).toHaveLength(32)
    expect(starts).toContain('2026-12-20T08:30:00Z')
    expect(starts).toContain('2026-12-20T09:30:00Z')
    expect(starts).not.toContain('2026-12-20T08:45:00Z')
    expect(starts).not.toContain('2026-12-20T09:00:00Z')
    expect(starts).not.toContain('2026-12-20T09:15:00Z')
    expect(starts).toContain('2026-12-20T06:00:00Z')
    expect(starts).toContain('2026-12-20T06:15:00Z')
  })

  it('возвращает ровно 14 дней с пустыми днями для длительности 540 минут', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType({
          id: 'strategy-session',
          name: 'Стратегическая сессия',
          description: 'Глубокая работа над задачами',
          durationMinutes: 540,
        }),
      ],
      bookings: [
        {
          start: new Date('2026-12-21T09:00:00Z'),
          end: new Date('2026-12-21T09:30:00Z'),
        },
      ],
    })

    const { body } = await getSlots(baseUrl, 'strategy-session')

    expect(body.data.days).toHaveLength(14)
    expect(body.data.days[0]).toEqual({ date: '2026-12-20', slots: [] })
    expect(body.data.days[1]).toEqual({ date: '2026-12-21', slots: [] })
    for (let dayIndex = 2; dayIndex < 14; dayIndex += 1) {
      const day = body.data.days[dayIndex]
      expect(day.slots).toHaveLength(1)
      expect(day.slots[0].end).toBe(`${day.date}T15:00:00Z`)
      expect(day.slots[0].start).toBe(`${day.date}T06:00:00Z`)
    }
  })

  it('определяет границу Окна записи по Europe/Moscow около полуночи', async () => {
    const beforeMidnight = await startTestServer({
      now: '2026-12-20T20:59:59Z',
      meetingTypes: [meetingType()],
    })
    const beforeMidnightSlots = await getSlots(beforeMidnight.baseUrl, 'intro-call')

    expect(beforeMidnightSlots.body.data.window).toEqual({
      startDate: '2026-12-20',
      endDateExclusive: '2027-01-03',
    })
    expect(beforeMidnightSlots.body.data.days).toHaveLength(14)
    expect(beforeMidnightSlots.body.data.days[0]).toEqual({ date: '2026-12-20', slots: [] })
    expect(beforeMidnightSlots.body.data.days[1].slots[0].start).toBe('2026-12-21T06:00:00Z')
    expect(beforeMidnightSlots.body.data.days.at(-1).date).toBe('2027-01-02')
    expect(beforeMidnightSlots.body.data.days.at(-1).slots.at(-1).end).toBe('2027-01-02T15:00:00Z')

    const atMidnight = await startTestServer({
      now: '2026-12-20T21:00:00Z',
      meetingTypes: [meetingType()],
    })
    const atMidnightSlots = await getSlots(atMidnight.baseUrl, 'intro-call')

    expect(atMidnightSlots.body.data.window).toEqual({
      startDate: '2026-12-21',
      endDateExclusive: '2027-01-04',
    })
    expect(atMidnightSlots.body.data.days).toHaveLength(14)
    expect(atMidnightSlots.body.data.days[0].date).toBe('2026-12-21')
    expect(atMidnightSlots.body.data.days[0].slots).toHaveLength(35)
    expect(atMidnightSlots.body.data.days.at(-1).date).toBe('2027-01-03')
  })

  it('возвращает 404 MEETING_TYPE_NOT_FOUND для неизвестного и синтаксически неверного id', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [meetingType()],
    })

    for (const id of ['missing-type', 'Bad%20ID', 'UPPERCASE', 'bad_id']) {
      const { status, body } = await getSlots(baseUrl, id)

      expect(status).toBe(404)
      expect(body).toEqual({
        code: 'MEETING_TYPE_NOT_FOUND',
        message: 'Тип встречи не найден',
      })
    }
  })
})
