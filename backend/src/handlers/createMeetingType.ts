import type { ErrorResponse, MeetingTypeDataResponse } from '../generated/models.js'
import type { CreateMeetingTypeContext } from '../generated/models.context.js'
import { CreateMeetingTypeBody } from '../generated/models.zod.js'
import {
  createErrorResponse,
  parseAndValidateJsonBody,
  validationMessages,
} from '../validation/request-validation.js'

export const createMeetingTypeHandlers = [
  async (c: CreateMeetingTypeContext) => {
    const validatedBody = await parseAndValidateJsonBody(c.req, CreateMeetingTypeBody, {
      trimFields: ['name', 'description'],
    })
    if (!validatedBody.ok) {
      const error: ErrorResponse = validatedBody.error
      return c.json(error, validatedBody.status)
    }

    const result = c.get('store').create(validatedBody.data)
    if (!result.ok) {
      const error = createErrorResponse(
        'MEETING_TYPE_ALREADY_EXISTS',
        validationMessages.meetingTypeAlreadyExists,
      )
      return c.json<ErrorResponse>(error, 409)
    }

    const response: MeetingTypeDataResponse = { data: result.meetingType }
    return c.json<MeetingTypeDataResponse>(response, 201)
  },
] as const
