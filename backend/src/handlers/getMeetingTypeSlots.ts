import { ownerSchedule } from '../domain/schedule.js'
import { buildSlotsCalendar } from '../domain/slots.js'
import { formatUtcDateTime } from '../domain/time.js'
import type { ErrorResponse, SlotsCalendarResponse } from '../generated/models.js'
import type { GetMeetingTypeSlotsContext } from '../generated/models.context.js'
import { createErrorResponse, validationMessages } from '../validation/request-validation.js'

export const getMeetingTypeSlotsHandlers = [
  (c: GetMeetingTypeSlotsContext) => {
    const meetingType = c.get('store').get(c.req.param('id'))
    if (!meetingType) {
      const error: ErrorResponse = createErrorResponse(
        'MEETING_TYPE_NOT_FOUND',
        validationMessages.meetingTypeNotFound,
      )
      return c.json<ErrorResponse>(error, 404)
    }

    const calendar = buildSlotsCalendar({
      durationMinutes: meetingType.durationMinutes,
      now: c.get('now')(),
      bookings: c.get('bookings').listIntervals(),
      schedule: ownerSchedule,
    })

    const response: SlotsCalendarResponse = {
      data: {
        timeZone: calendar.timeZone,
        window: calendar.window,
        days: calendar.days.map((day) => ({
          date: day.date,
          slots: day.slots.map((slot) => ({
            start: formatUtcDateTime(slot.start),
            end: formatUtcDateTime(slot.end),
          })),
        })),
      },
    }

    return c.json<SlotsCalendarResponse>(response, 200)
  },
] as const
