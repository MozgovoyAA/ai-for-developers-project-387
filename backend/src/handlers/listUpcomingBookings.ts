import { buildUpcomingBookings } from '../domain/bookings.js'
import type { UpcomingBookingListResponse } from '../generated/models.js'
import type { ListUpcomingBookingsContext } from '../generated/models.context.js'

export const listUpcomingBookingsHandlers = [
  (c: ListUpcomingBookingsContext) => {
    const response: UpcomingBookingListResponse = {
      data: buildUpcomingBookings({
        bookings: c.get('bookings').listBookings(),
        now: c.get('now')(),
        getMeetingType: (id) => c.get('store').get(id),
      }),
    }
    return c.json<UpcomingBookingListResponse>(response, 200)
  },
] as const
