import { describe, expect, it } from 'vitest'

import { createSchedule, ownerSchedule } from './domain/schedule.js'
import { buildSlotsCalendar, intervalsOverlap, type TimeInterval } from './domain/slots.js'

function interval(start: string, end: string): TimeInterval {
  return { start: new Date(start), end: new Date(end) }
}

function slotsOn(calendar: ReturnType<typeof buildSlotsCalendar>, date: string) {
  return calendar.days.find((day) => day.date === date)?.slots ?? []
}

function iso(value: Date) {
  return value.toISOString()
}

describe('Пересечение полуинтервалов', () => {
  it('обнаруживает частичное пересечение, полное совпадение и вложение', () => {
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
        interval('2026-12-21T09:15:00Z', '2026-12-21T09:45:00Z'),
      ),
    ).toBe(true)
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
      ),
    ).toBe(true)
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
        interval('2026-12-21T09:05:00Z', '2026-12-21T09:25:00Z'),
      ),
    ).toBe(true)
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:05:00Z', '2026-12-21T09:25:00Z'),
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
      ),
    ).toBe(true)
  })

  it('разрешает примыкание с обеих сторон и непересекающиеся интервалы', () => {
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
        interval('2026-12-21T09:30:00Z', '2026-12-21T10:00:00Z'),
      ),
    ).toBe(false)
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:30:00Z', '2026-12-21T10:00:00Z'),
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
      ),
    ).toBe(false)
    expect(
      intervalsOverlap(
        interval('2026-12-21T09:00:00Z', '2026-12-21T09:30:00Z'),
        interval('2026-12-21T10:00:00Z', '2026-12-21T10:30:00Z'),
      ),
    ).toBe(false)
  })
})

describe('Конфигурация расписания', () => {
  it('централизованно задаёт Europe/Moscow, Рабочие часы 09:00–18:00, сетку 15 минут и окно 14 дней', () => {
    expect(ownerSchedule).toEqual({
      timeZone: 'Europe/Moscow',
      workingHours: { startMinutes: 540, endMinutes: 1080 },
      slotGrid: { startMinutes: 540, stepMinutes: 15 },
      bookingWindowDays: 14,
    })
  })

  it('проверяет корректность идентификатора IANA часового пояса', () => {
    expect(() =>
      createSchedule({
        ...ownerSchedule,
        timeZone: 'Unknown/Zone',
      }),
    ).toThrow()
  })
})

describe('Генерация Слотов', () => {
  const now = new Date('2026-12-20T00:00:00Z')

  it('строит Слоты по сетке 15 минут с учётом длительности и Рабочих часов', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 30,
      now,
      bookings: [],
      schedule: ownerSchedule,
    })

    const daySlots = slotsOn(calendar, '2026-12-20')
    expect(daySlots).toHaveLength(35)
    expect(iso(daySlots[0].start)).toBe('2026-12-20T06:00:00.000Z')
    expect(iso(daySlots[0].end)).toBe('2026-12-20T06:30:00.000Z')
    expect(iso(daySlots[1].start)).toBe('2026-12-20T06:15:00.000Z')
    expect(iso(daySlots.at(-1)!.start)).toBe('2026-12-20T14:30:00.000Z')
    expect(iso(daySlots.at(-1)!.end)).toBe('2026-12-20T15:00:00.000Z')

    for (const slot of daySlots) {
      expect(slot.start.getTime()).toBeGreaterThanOrEqual(
        new Date('2026-12-20T06:00:00Z').getTime(),
      )
      expect(slot.end.getTime()).toBeLessThanOrEqual(new Date('2026-12-20T15:00:00Z').getTime())
      expect(slot.end.getTime() - slot.start.getTime()).toBe(30 * 60 * 1000)
    }
  })

  it('не зависит от шага сетки: длительность может не быть кратной 15 минутам', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 16,
      now,
      bookings: [],
      schedule: ownerSchedule,
    })

    const daySlots = slotsOn(calendar, '2026-12-20')
    expect(iso(daySlots.at(-1)!.start)).toBe('2026-12-20T14:30:00.000Z')
    expect(iso(daySlots.at(-1)!.end)).toBe('2026-12-20T14:46:00.000Z')
    expect(daySlots.every((slot) => slot.start.getUTCMinutes() % 15 === 0)).toBe(true)
  })

  it('включает только Слоты, целиком помещающиеся в Рабочие часы', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 540,
      now,
      bookings: [],
      schedule: ownerSchedule,
    })

    const daySlots = slotsOn(calendar, '2026-12-20')
    expect(daySlots).toHaveLength(1)
    expect(iso(daySlots[0].start)).toBe('2026-12-20T06:00:00.000Z')
    expect(iso(daySlots[0].end)).toBe('2026-12-20T15:00:00.000Z')
  })

  it('работает ежедневно, включая выходные', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 60,
      now,
      bookings: [],
      schedule: ownerSchedule,
    })

    expect(calendar.days).toHaveLength(14)
    for (const day of calendar.days) {
      expect(day.slots).toHaveLength(33)
      expect(iso(day.slots[0].start).slice(11)).toBe('06:00:00.000Z')
      expect(iso(day.slots.at(-1)!.start).slice(11)).toBe('14:00:00.000Z')
      expect(iso(day.slots.at(-1)!.end).slice(11)).toBe('15:00:00.000Z')
    }
  })

  it('не прореживает пересекающиеся между собой потенциальные Слоты', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 30,
      now,
      bookings: [],
      schedule: ownerSchedule,
    })

    const daySlots = slotsOn(calendar, '2026-12-20')
    expect(daySlots.some((slot) => iso(slot.start) === '2026-12-20T06:00:00.000Z')).toBe(true)
    expect(daySlots.some((slot) => iso(slot.start) === '2026-12-20T06:15:00.000Z')).toBe(true)
    expect(
      intervalsOverlap(
        interval('2026-12-20T06:00:00Z', '2026-12-20T06:30:00Z'),
        interval('2026-12-20T06:15:00Z', '2026-12-20T06:45:00Z'),
      ),
    ).toBe(true)
  })

  it('исключает Слоты, пересекающиеся с Бронированием, и разрешает примыкание с обеих сторон', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 30,
      now,
      bookings: [interval('2026-12-20T09:00:00Z', '2026-12-20T09:30:00Z')],
      schedule: ownerSchedule,
    })

    const starts = slotsOn(calendar, '2026-12-20').map((slot) => iso(slot.start))
    expect(starts).toContain('2026-12-20T08:30:00.000Z') // 11:30–12:00 МСК, примыкает слева
    expect(starts).toContain('2026-12-20T09:30:00.000Z') // 12:30–13:00 МСК, примыкает справа
    expect(starts).not.toContain('2026-12-20T08:45:00.000Z')
    expect(starts).not.toContain('2026-12-20T09:00:00.000Z')
    expect(starts).not.toContain('2026-12-20T09:15:00.000Z')
  })

  it('исключает Слоты с началом не строго позже now и сохраняет пустой день в ответе', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 30,
      now: new Date('2026-12-20T09:00:00Z'), // 12:00 МСК
      bookings: [],
      schedule: ownerSchedule,
    })

    const today = slotsOn(calendar, '2026-12-20')
    expect(today).toHaveLength(22)
    expect(iso(today[0].start)).toBe('2026-12-20T09:15:00.000Z')
    expect(
      today.every((slot) => slot.start.getTime() > new Date('2026-12-20T09:00:00Z').getTime()),
    ).toBe(true)

    const lateCalendar = buildSlotsCalendar({
      durationMinutes: 30,
      now: new Date('2026-12-20T15:30:00Z'), // 18:30 МСК
      bookings: [],
      schedule: ownerSchedule,
    })
    expect(lateCalendar.days).toHaveLength(14)
    expect(slotsOn(lateCalendar, '2026-12-20')).toEqual([])
    expect(slotsOn(lateCalendar, '2026-12-21')).toHaveLength(35)
  })

  it('строит Окно записи из 14 календарных дней по Europe/Moscow с границей в полночь', () => {
    const beforeMidnight = buildSlotsCalendar({
      durationMinutes: 30,
      now: new Date('2026-12-20T20:59:59Z'), // 23:59:59 МСК 20 декабря
      bookings: [],
      schedule: ownerSchedule,
    })
    expect(beforeMidnight.timeZone).toBe('Europe/Moscow')
    expect(beforeMidnight.window).toEqual({
      startDate: '2026-12-20',
      endDateExclusive: '2027-01-03',
    })
    expect(beforeMidnight.days).toHaveLength(14)
    expect(beforeMidnight.days[0].date).toBe('2026-12-20')
    expect(beforeMidnight.days.at(-1)!.date).toBe('2027-01-02')
    expect(iso(slotsOn(beforeMidnight, '2026-12-21')[0].start)).toBe('2026-12-21T06:00:00.000Z')
    expect(iso(slotsOn(beforeMidnight, '2027-01-02').at(-1)!.end)).toBe('2027-01-02T15:00:00.000Z')

    const atMidnight = buildSlotsCalendar({
      durationMinutes: 30,
      now: new Date('2026-12-20T21:00:00Z'), // 00:00 МСК 21 декабря
      bookings: [],
      schedule: ownerSchedule,
    })
    expect(atMidnight.window).toEqual({
      startDate: '2026-12-21',
      endDateExclusive: '2027-01-04',
    })
    expect(atMidnight.days).toHaveLength(14)
    expect(atMidnight.days[0].date).toBe('2026-12-21')
    expect(atMidnight.days.at(-1)!.date).toBe('2027-01-03')
  })

  it('не расширяет Окно записи, если на сегодня Слотов не осталось', () => {
    const calendar = buildSlotsCalendar({
      durationMinutes: 30,
      now: new Date('2026-12-20T15:01:00Z'), // 18:01 МСК
      bookings: [],
      schedule: ownerSchedule,
    })

    expect(calendar.window).toEqual({
      startDate: '2026-12-20',
      endDateExclusive: '2027-01-03',
    })
    expect(calendar.days).toHaveLength(14)
    expect(slotsOn(calendar, '2026-12-20')).toEqual([])
    expect(slotsOn(calendar, '2027-01-02')).toHaveLength(35)
  })
})
