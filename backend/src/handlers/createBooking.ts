import { randomUUID } from 'node:crypto'

import { ownerSchedule } from '../domain/schedule.js'
import { findSlotViolation, type SlotViolation } from '../domain/slots.js'
import {
  formatUtcDateTime,
  isValidUtcDateTime,
  minutesToMilliseconds,
  parseUtcDateTimeWithFraction,
} from '../domain/time.js'
import type { Booking, BookingDataResponse, ErrorResponse } from '../generated/models.js'
import type { CreateBookingContext } from '../generated/models.context.js'
import { CreateBookingBody } from '../generated/models.zod.js'
import {
  createErrorResponse,
  parseAndValidateJsonBody,
  validationMessages,
} from '../validation/request-validation.js'

const slotViolationMessages: Record<SlotViolation, string> = {
  SLOT_OUTSIDE_WINDOW: validationMessages.slotOutsideWindow,
  SLOT_OUTSIDE_WORKING_HOURS: validationMessages.slotOutsideWorkingHours,
  SLOT_NOT_ON_GRID: validationMessages.slotNotOnGrid,
  SLOT_IN_PAST: validationMessages.slotInPast,
}

export const createBookingHandlers = [
  async (c: CreateBookingContext) => {
    const validatedBody = await parseAndValidateJsonBody(c.req, CreateBookingBody, {
      trimFields: ['guest.name', 'guest.email'],
      constraints: [
        {
          path: 'start',
          isValid: (value) => typeof value === 'string' && isValidUtcDateTime(value),
          message: validationMessages.invalidFormat,
        },
      ],
    })
    if (!validatedBody.ok) {
      const error: ErrorResponse = validatedBody.error
      return c.json(error, validatedBody.status)
    }

    const input = validatedBody.data
    const meetingType = c.get('store').get(input.meetingTypeId)
    if (!meetingType) {
      const error = createErrorResponse(
        'MEETING_TYPE_NOT_FOUND',
        validationMessages.meetingTypeNotFound,
      )
      return c.json<ErrorResponse>(error, 422)
    }

    const parsedStart = parseUtcDateTimeWithFraction(input.start)
    if (!parsedStart) {
      const error = createErrorResponse('VALIDATION_ERROR', validationMessages.validationError)
      return c.json<ErrorResponse>(error, 422)
    }

    const now = c.get('now')()
    const violation = findSlotViolation({
      start: parsedStart.instant,
      hasNonZeroFractionalSeconds: parsedStart.hasNonZeroFractionalSeconds,
      durationMinutes: meetingType.durationMinutes,
      now,
      schedule: ownerSchedule,
    })
    if (violation) {
      const error = createErrorResponse(violation, slotViolationMessages[violation])
      return c.json<ErrorResponse>(error, 422)
    }

    const end = new Date(
      parsedStart.instant.getTime() + minutesToMilliseconds(meetingType.durationMinutes),
    )
    const booking: Booking = {
      id: randomUUID(),
      meetingTypeId: meetingType.id,
      start: formatUtcDateTime(parsedStart.instant),
      end: formatUtcDateTime(end),
      guest: {
        name: input.guest.name,
        email: input.guest.email,
      },
      createdAt: formatUtcDateTime(now),
    }
    const result = c.get('bookings').create(booking)
    if (!result.ok) {
      const error = createErrorResponse('SLOT_CONFLICT', validationMessages.slotConflict)
      return c.json<ErrorResponse>(error, 409)
    }

    const response: BookingDataResponse = { data: result.booking }
    return c.json<BookingDataResponse>(response, 201)
  },
] as const
