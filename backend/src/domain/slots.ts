import type { ScheduleConfig } from './schedule.js'
import {
  addDays,
  localDateInTimeZone,
  localDateTimeToUtc,
  minutesToMilliseconds,
  type LocalDate,
} from './time.js'

export type TimeInterval = {
  start: Date
  end: Date
}

export type CalendarSlot = TimeInterval

export type CalendarDay = {
  date: LocalDate
  slots: CalendarSlot[]
}

export type SlotsCalendar = {
  timeZone: string
  window: {
    startDate: LocalDate
    endDateExclusive: LocalDate
  }
  days: CalendarDay[]
}

export type SlotViolation =
  | 'SLOT_OUTSIDE_WINDOW'
  | 'SLOT_OUTSIDE_WORKING_HOURS'
  | 'SLOT_NOT_ON_GRID'
  | 'SLOT_IN_PAST'

export function intervalsOverlap(left: TimeInterval, right: TimeInterval) {
  return left.start.getTime() < right.end.getTime() && right.start.getTime() < left.end.getTime()
}

export function findSlotViolation(params: {
  start: Date
  hasNonZeroFractionalSeconds?: boolean
  durationMinutes: number
  now: Date
  schedule: ScheduleConfig
}): SlotViolation | null {
  const { start, hasNonZeroFractionalSeconds = false, durationMinutes, now, schedule } = params
  const { timeZone, workingHours, slotGrid, bookingWindowDays } = schedule

  const windowStartDate = localDateInTimeZone(now, timeZone)
  const windowEndDate = addDays(windowStartDate, bookingWindowDays)
  const windowStart = localDateTimeToUtc(windowStartDate, 0, timeZone)
  const windowEnd = localDateTimeToUtc(windowEndDate, 0, timeZone)
  const startMilliseconds = start.getTime()

  if (startMilliseconds < windowStart.getTime() || startMilliseconds >= windowEnd.getTime()) {
    return 'SLOT_OUTSIDE_WINDOW'
  }

  const startDate = localDateInTimeZone(start, timeZone)
  const workingStart = localDateTimeToUtc(startDate, workingHours.startMinutes, timeZone)
  const workingEnd = localDateTimeToUtc(startDate, workingHours.endMinutes, timeZone)
  const endMilliseconds = startMilliseconds + minutesToMilliseconds(durationMinutes)

  if (startMilliseconds < workingStart.getTime() || endMilliseconds > workingEnd.getTime()) {
    return 'SLOT_OUTSIDE_WORKING_HOURS'
  }

  const gridStart = localDateTimeToUtc(startDate, slotGrid.startMinutes, timeZone)
  const stepMilliseconds = minutesToMilliseconds(slotGrid.stepMinutes)
  const gridOffset = startMilliseconds - gridStart.getTime()
  if (hasNonZeroFractionalSeconds || gridOffset < 0 || gridOffset % stepMilliseconds !== 0) {
    return 'SLOT_NOT_ON_GRID'
  }

  if (startMilliseconds <= now.getTime()) {
    return 'SLOT_IN_PAST'
  }

  return null
}

export function buildSlotsCalendar(params: {
  durationMinutes: number
  now: Date
  bookings: readonly TimeInterval[]
  schedule: ScheduleConfig
}): SlotsCalendar {
  const { durationMinutes, now, bookings, schedule } = params
  const { timeZone, workingHours, slotGrid, bookingWindowDays } = schedule

  const startDate = localDateInTimeZone(now, timeZone)
  const endDateExclusive = addDays(startDate, bookingWindowDays)
  const durationMilliseconds = minutesToMilliseconds(durationMinutes)

  const days: CalendarDay[] = []
  for (let dayIndex = 0; dayIndex < bookingWindowDays; dayIndex += 1) {
    const date = addDays(startDate, dayIndex)
    const slots: CalendarSlot[] = []

    for (
      let startMinutes = slotGrid.startMinutes;
      startMinutes < workingHours.endMinutes;
      startMinutes += slotGrid.stepMinutes
    ) {
      const slotStart = localDateTimeToUtc(date, startMinutes, timeZone)
      const violation = findSlotViolation({ start: slotStart, durationMinutes, now, schedule })
      if (violation !== null) {
        continue
      }

      const slot: CalendarSlot = {
        start: slotStart,
        end: new Date(slotStart.getTime() + durationMilliseconds),
      }
      if (bookings.some((booking) => intervalsOverlap(slot, booking))) {
        continue
      }

      slots.push(slot)
    }

    days.push({ date, slots })
  }

  return {
    timeZone,
    window: { startDate, endDateExclusive },
    days,
  }
}
