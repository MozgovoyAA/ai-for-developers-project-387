import { describe, expect, it } from 'vitest'

import { ownerSchedule } from './domain/schedule.js'
import { findSlotViolation } from './domain/slots.js'
import { parseUtcDateTime } from './domain/time.js'

const now = new Date('2026-12-20T09:00:00Z') // 12:00 по Europe/Moscow

function violation(start: string, durationMinutes = 30) {
  return findSlotViolation({
    start: new Date(start),
    durationMinutes,
    now,
    schedule: ownerSchedule,
  })
}

describe('Проверка Слота для создания Бронирования', () => {
  it('разрешает Слот на сетке внутри Окна записи, Рабочих часов и строго позже now', () => {
    expect(violation('2026-12-20T09:15:00Z')).toBeNull() // 12:15 МСК сегодня
    expect(violation('2026-12-21T06:00:00Z')).toBeNull() // 09:00 МСК завтра
    expect(violation('2026-12-21T14:30:00Z')).toBeNull() // 17:30 МСК, конец 18:00
    expect(violation('2026-12-21T06:00:00Z', 540)).toBeNull() // 09:00–18:00 МСК
  })

  it('возвращает SLOT_OUTSIDE_WINDOW для вчера, границы окончания окна и даты за окном', () => {
    expect(violation('2026-12-19T06:00:00Z')).toBe('SLOT_OUTSIDE_WINDOW')
    expect(violation('2027-01-02T06:00:00Z')).toBeNull() // 09:00 МСК последнего дня
    expect(violation('2027-01-02T21:00:00Z')).toBe('SLOT_OUTSIDE_WINDOW') // 00:00 МСК за окном
    expect(violation('2027-01-03T06:00:00Z')).toBe('SLOT_OUTSIDE_WINDOW')
  })

  it('учитывает границу Окна записи по Europe/Moscow при смене суток', () => {
    const beforeMidnight = new Date('2026-12-20T20:59:59Z') // 23:59:59 МСК
    const afterMidnight = new Date('2026-12-20T21:00:00Z') // 00:00 МСК 21 декабря

    expect(
      findSlotViolation({
        start: new Date('2026-12-19T06:00:00Z'),
        durationMinutes: 30,
        now: beforeMidnight,
        schedule: ownerSchedule,
      }),
    ).toBe('SLOT_OUTSIDE_WINDOW')
    expect(
      findSlotViolation({
        start: new Date('2026-12-21T06:00:00Z'),
        durationMinutes: 30,
        now: beforeMidnight,
        schedule: ownerSchedule,
      }),
    ).toBeNull()
    expect(
      findSlotViolation({
        start: new Date('2026-12-20T06:00:00Z'),
        durationMinutes: 30,
        now: afterMidnight,
        schedule: ownerSchedule,
      }),
    ).toBe('SLOT_OUTSIDE_WINDOW')
    expect(
      findSlotViolation({
        start: new Date('2026-12-21T06:00:00Z'),
        durationMinutes: 30,
        now: afterMidnight,
        schedule: ownerSchedule,
      }),
    ).toBeNull()
  })

  it('возвращает SLOT_OUTSIDE_WORKING_HOURS, если Слот не помещается в 09:00–18:00 по Москве', () => {
    expect(violation('2026-12-21T05:52:00Z')).toBe('SLOT_OUTSIDE_WORKING_HOURS') // 08:52 МСК
    expect(violation('2026-12-21T14:45:00Z')).toBe('SLOT_OUTSIDE_WORKING_HOURS') // 17:45 МСК, +30 мин
    expect(violation('2026-12-21T06:15:00Z', 540)).toBe('SLOT_OUTSIDE_WORKING_HOURS') // 09:15–18:15
    expect(violation('2026-12-21T14:30:00Z', 31)).toBe('SLOT_OUTSIDE_WORKING_HOURS') // 17:30 + 31 мин
  })

  it('возвращает SLOT_NOT_ON_GRID для старта не на сетке 09:00 + 15 минут и ненулевых секунд или долей секунды', () => {
    expect(violation('2026-12-21T06:07:00Z')).toBe('SLOT_NOT_ON_GRID') // 09:07 МСК
    expect(violation('2026-12-21T06:00:30Z')).toBe('SLOT_NOT_ON_GRID')
    expect(violation('2026-12-21T06:00:00.500Z')).toBe('SLOT_NOT_ON_GRID')
    expect(violation('2026-12-21T05:45:00Z')).toBe('SLOT_OUTSIDE_WORKING_HOURS') // 08:45 МСК
  })

  it('возвращает SLOT_IN_PAST для Слота с началом не строго позже now', () => {
    expect(violation('2026-12-20T08:45:00Z')).toBe('SLOT_IN_PAST') // 11:45 МСК
    expect(violation('2026-12-20T09:00:00Z')).toBe('SLOT_IN_PAST') // ровно now
    expect(violation('2026-12-20T09:15:00Z')).toBeNull()
  })

  it('проверяет условия в приоритете: окно → рабочие часы → сетка → прошедшее время', () => {
    expect(violation('2026-12-19T05:52:30Z')).toBe('SLOT_OUTSIDE_WINDOW')
    expect(violation('2026-12-20T05:52:30Z')).toBe('SLOT_OUTSIDE_WORKING_HOURS')
    expect(violation('2026-12-20T08:47:00Z')).toBe('SLOT_NOT_ON_GRID')
    expect(violation('2026-12-20T08:45:00Z')).toBe('SLOT_IN_PAST')
  })
})

describe('Разбор UTC-момента времени', () => {
  it('принимает RFC 3339 с суффиксом Z без дробной части и с нулевой дробной частью', () => {
    expect(parseUtcDateTime('2026-12-21T09:00:00Z')?.toISOString()).toBe('2026-12-21T09:00:00.000Z')
    expect(parseUtcDateTime('2026-12-21T09:00:00.000Z')?.toISOString()).toBe(
      '2026-12-21T09:00:00.000Z',
    )
    expect(parseUtcDateTime('2026-12-21T09:00:00.000000Z')?.toISOString()).toBe(
      '2026-12-21T09:00:00.000Z',
    )
  })

  it('отвергает любую ненулевую дробную часть секунд, включая меньше миллисекунды', () => {
    for (const value of [
      '2026-12-21T09:00:00.500Z',
      '2026-12-21T09:00:00.001Z',
      '2026-12-21T09:00:00.0001Z',
      '2026-12-21T09:00:00.0000001Z',
    ]) {
      expect(parseUtcDateTime(value)).toBeNull()
    }
  })

  it('отклоняет смещение, отсутствие Z, несуществующую дату и мусор', () => {
    for (const value of [
      '2026-12-21T09:00:00+03:00',
      '2026-12-21T09:00:00',
      '2026-02-30T09:00:00Z',
      '2026-13-01T09:00:00Z',
      '2026-12-21T25:00:00Z',
      'not-a-date',
      '2026-12-21 09:00:00Z',
    ]) {
      expect(parseUtcDateTime(value)).toBeNull()
    }
  })
})
