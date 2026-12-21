import type { Booking, MeetingType, UpcomingBooking } from '../generated/models.js'
import { intervalsOverlap, type TimeInterval } from './slots.js'
import { formatUtcDateTime, parseUtcDateTimeWithFraction } from './time.js'

export type CreateBookingResult = { ok: true; booking: Booking } | { ok: false; reason: 'conflict' }

export interface BookingStore {
  listIntervals(): TimeInterval[]
  listBookings(): Booking[]
  create(input: Booking): CreateBookingResult
}

export function createInMemoryBookingStore(
  seedBookings: readonly TimeInterval[] = [],
): BookingStore {
  const initialIntervals = seedBookings.map(toInterval)
  const records: Booking[] = []

  return {
    listIntervals() {
      return [...initialIntervals, ...records].map(toInterval)
    },

    listBookings() {
      return records.map(cloneBooking)
    },

    create(input) {
      const booking = cloneBooking(input)
      const interval = toInterval(booking)
      const hasConflict = [...initialIntervals, ...records].some((existing) =>
        intervalsOverlap(interval, toInterval(existing)),
      )
      if (hasConflict) {
        return { ok: false, reason: 'conflict' }
      }

      records.push(booking)
      return { ok: true, booking: cloneBooking(booking) }
    },
  }
}

export function buildUpcomingBookings(params: {
  bookings: readonly Booking[]
  now: Date
  getMeetingType: (id: string) => MeetingType | undefined
}): UpcomingBooking[] {
  const { bookings, now, getMeetingType } = params
  const upcoming: UpcomingBooking[] = []
  const nowMilliseconds = now.getTime()

  for (const booking of bookings) {
    const start = parseUtcDateTimeWithFraction(booking.start)?.instant
    const end = parseUtcDateTimeWithFraction(booking.end)?.instant
    const createdAt = parseUtcDateTimeWithFraction(booking.createdAt)?.instant
    if (!start || !end || !createdAt) {
      throw new Error('Бронирование содержит некорректное время')
    }
    if (start.getTime() <= nowMilliseconds) {
      continue
    }

    const meetingType = getMeetingType(booking.meetingTypeId)
    if (!meetingType) {
      throw new Error(`Тип встречи ${booking.meetingTypeId} не найден`)
    }

    upcoming.push({
      id: booking.id,
      meetingType,
      start: formatUtcDateTime(start),
      end: formatUtcDateTime(end),
      guest: {
        name: booking.guest.name,
        email: booking.guest.email,
      },
      createdAt: formatUtcDateTime(createdAt),
    })
  }

  return upcoming.sort((left, right) => Date.parse(left.start) - Date.parse(right.start))
}

function toInterval(booking: { start: string | Date; end: string | Date }): TimeInterval {
  return {
    start: new Date(booking.start),
    end: new Date(booking.end),
  }
}

function cloneBooking(booking: Booking): Booking {
  return {
    id: booking.id,
    meetingTypeId: booking.meetingTypeId,
    start: booking.start,
    end: booking.end,
    guest: {
      name: booking.guest.name,
      email: booking.guest.email,
    },
    createdAt: booking.createdAt,
  }
}
