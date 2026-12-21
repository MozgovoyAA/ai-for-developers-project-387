import "@typespec/http";
import "@typespec/openapi";

using TypeSpec.Http;
using TypeSpec.OpenAPI;

@service(#{ title: "Calendar Calls API" })
namespace CalendarCalls;

enum ErrorCode {
  INVALID_JSON,
  VALIDATION_ERROR,
  MEETING_TYPE_ALREADY_EXISTS,
  MEETING_TYPE_NOT_FOUND,
  SLOT_OUTSIDE_WINDOW,
  SLOT_OUTSIDE_WORKING_HOURS,
  SLOT_NOT_ON_GRID,
  SLOT_IN_PAST,
  SLOT_CONFLICT,
}

model ErrorResponse {
  code: ErrorCode;
  message: string;
  fields?: Record<string>;
}

model MeetingType {
  @minLength(1)
  @maxLength(64)
  @pattern("^[a-z0-9]+(?:-[a-z0-9]+)*$")
  id: string;

  @minLength(1)
  @maxLength(100)
  name: string;

  @minLength(1)
  @maxLength(1000)
  description: string;

  @minValue(1)
  @maxValue(540)
  durationMinutes: int32;
}

model CreateMeetingTypeRequest is MeetingType;

model MeetingTypeDataResponse {
  data: MeetingType;
}

model MeetingTypeListResponse {
  data: MeetingType[];
}

model Slot {
  start: utcDateTime;
  end: utcDateTime;
}

model CalendarDay {
  @pattern("^\\d{4}-\\d{2}-\\d{2}$")
  date: string;

  slots: Slot[];
}

model BookingWindow {
  @pattern("^\\d{4}-\\d{2}-\\d{2}$")
  startDate: string;

  @pattern("^\\d{4}-\\d{2}-\\d{2}$")
  endDateExclusive: string;
}

model SlotsCalendar {
  timeZone: string;
  window: BookingWindow;
  days: CalendarDay[];
}

model SlotsCalendarResponse {
  data: SlotsCalendar;
}

model Guest {
  @minLength(1)
  @maxLength(100)
  name: string;

  @maxLength(254)
  @format("email")
  email: string;
}

model Booking {
  id: string;
  meetingTypeId: string;
  start: utcDateTime;
  end: utcDateTime;
  guest: Guest;
  createdAt: utcDateTime;
}

model CreateBookingRequest {
  meetingTypeId: string;
  start: utcDateTime;
  guest: Guest;
}

model BookingDataResponse {
  data: Booking;
}

model UpcomingBooking {
  id: string;
  meetingType: MeetingType;
  start: utcDateTime;
  end: utcDateTime;
  guest: Guest;
  createdAt: utcDateTime;
}

model UpcomingBookingListResponse {
  data: UpcomingBooking[];
}

@route("/api/meeting-types")
@tag("MeetingTypes")
interface MeetingTypes {
  @post
  @operationId("createMeetingType")
  createMeetingType(@body body: CreateMeetingTypeRequest):
    | {
        @statusCode statusCode: 201;
        @body body: MeetingTypeDataResponse;
      }
    | {
        @statusCode statusCode: 400;
        @body body: ErrorResponse;
      }
    | {
        @statusCode statusCode: 409;
        @body body: ErrorResponse;
      }
    | {
        @statusCode statusCode: 422;
        @body body: ErrorResponse;
      };

  @get
  @operationId("listMeetingTypes")
  listMeetingTypes(): {
    @statusCode statusCode: 200;
    @body body: MeetingTypeListResponse;
  };

  @get
  @route("/{id}/slots")
  @operationId("getMeetingTypeSlots")
  getMeetingTypeSlots(@path id: string):
    | {
        @statusCode statusCode: 200;
        @body body: SlotsCalendarResponse;
      }
    | {
        @statusCode statusCode: 404;
        @body body: ErrorResponse;
      };
}

@route("/api/bookings")
@tag("Bookings")
interface Bookings {
  @post
  @operationId("createBooking")
  createBooking(@body body: CreateBookingRequest):
    | {
        @statusCode statusCode: 201;
        @body body: BookingDataResponse;
      }
    | {
        @statusCode statusCode: 400;
        @body body: ErrorResponse;
      }
    | {
        @statusCode statusCode: 409;
        @body body: ErrorResponse;
      }
    | {
        @statusCode statusCode: 422;
        @body body: ErrorResponse;
      };

  @get
  @route("/upcoming")
  @operationId("listUpcomingBookings")
  listUpcomingBookings(): {
    @statusCode statusCode: 200;
    @body body: UpcomingBookingListResponse;
  };
}
