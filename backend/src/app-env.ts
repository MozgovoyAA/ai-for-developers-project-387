import type { BookingStore } from './domain/bookings.js'
import type { MeetingTypeStore } from './domain/meeting-types.js'

export type AppEnv = {
  Variables: {
    store: MeetingTypeStore
    bookings: BookingStore
    now: () => Date
  }
}
