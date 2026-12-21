import type { MeetingTypeListResponse } from '../generated/models.js'
import type { ListMeetingTypesContext } from '../generated/models.context.js'

export const listMeetingTypesHandlers = [
  (c: ListMeetingTypesContext) => {
    const response: MeetingTypeListResponse = { data: c.get('store').list() }
    return c.json<MeetingTypeListResponse>(response, 200)
  },
] as const
