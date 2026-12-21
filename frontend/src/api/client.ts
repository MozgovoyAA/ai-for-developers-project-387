import {
  createBooking as sdkCreateBooking,
  createMeetingType as sdkCreateMeetingType,
  getMeetingTypeSlots as sdkGetMeetingTypeSlots,
  listMeetingTypes as sdkListMeetingTypes,
  listUpcomingBookings as sdkListUpcomingBookings,
} from '../generated/api'
import type {
  Booking,
  CreateBookingRequest,
  CreateMeetingTypeRequest,
  MeetingType,
  SlotsCalendar,
  UpcomingBooking,
} from '../generated/models'

export class ApiError extends Error {
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(code: string, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.fields = fields
  }
}

type SdkResponse = {
  status: number
  data: unknown
}

async function request<T>(sdkCall: () => Promise<SdkResponse>, expectedStatus: number): Promise<T> {
  let response: SdkResponse
  try {
    response = await sdkCall()
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Не удалось выполнить запрос')
  }

  if (response.status === expectedStatus) {
    return (response.data as { data: T }).data
  }

  throw toApiError(response.data)
}

export function createBooking(requestBody: CreateBookingRequest): Promise<Booking> {
  return request(() => sdkCreateBooking(requestBody), 201)
}

export function createMeetingType(requestBody: CreateMeetingTypeRequest): Promise<MeetingType> {
  return request(() => sdkCreateMeetingType(requestBody), 201)
}

export function listMeetingTypes(): Promise<MeetingType[]> {
  return request(() => sdkListMeetingTypes(), 200)
}

export function getMeetingTypeSlots(id: string): Promise<SlotsCalendar> {
  return request(() => sdkGetMeetingTypeSlots(id), 200)
}

export function listUpcomingBookings(): Promise<UpcomingBooking[]> {
  return request(() => sdkListUpcomingBookings(), 200)
}

function toApiError(payload: unknown) {
  if (
    isRecord(payload) &&
    typeof payload.code === 'string' &&
    typeof payload.message === 'string'
  ) {
    return new ApiError(payload.code, payload.message, parseFields(payload.fields))
  }

  return new ApiError('UNKNOWN_ERROR', 'Не удалось выполнить запрос')
}

function parseFields(value: unknown) {
  if (!isRecord(value)) {
    return undefined
  }

  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
