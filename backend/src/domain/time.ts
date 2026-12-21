export type LocalDate = string

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function getFormatter(timeZone: string) {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

function getZonedParts(instant: Date, timeZone: string): ZonedParts {
  const values = new Map(
    getFormatter(timeZone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  )

  return {
    year: Number(values.get('year')),
    month: Number(values.get('month')),
    day: Number(values.get('day')),
    hour: Number(values.get('hour')),
    minute: Number(values.get('minute')),
    second: Number(values.get('second')),
  }
}

function getOffsetMilliseconds(instantMilliseconds: number, timeZone: string) {
  const parts = getZonedParts(new Date(instantMilliseconds), timeZone)
  const asUtcMilliseconds = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  return asUtcMilliseconds - Math.floor(instantMilliseconds / 1000) * 1000
}

export function localDateInTimeZone(instant: Date, timeZone: string): LocalDate {
  const parts = getZonedParts(instant, timeZone)
  const month = String(parts.month).padStart(2, '0')
  const day = String(parts.day).padStart(2, '0')
  return `${parts.year}-${month}-${day}`
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return shifted.toISOString().slice(0, 10)
}

export function localDateTimeToUtc(date: LocalDate, minutesOfDay: number, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const hour = Math.floor(minutesOfDay / 60)
  const minute = minutesOfDay % 60
  const naiveUtcMilliseconds = Date.UTC(year, month - 1, day, hour, minute)

  const firstOffset = getOffsetMilliseconds(naiveUtcMilliseconds, timeZone)
  let result = naiveUtcMilliseconds - firstOffset
  const secondOffset = getOffsetMilliseconds(result, timeZone)
  if (secondOffset !== firstOffset) {
    result = naiveUtcMilliseconds - secondOffset
  }

  return new Date(result)
}

export function formatUtcDateTime(instant: Date): string {
  const iso = instant.toISOString()
  return iso.endsWith('.000Z') ? `${iso.slice(0, -5)}Z` : iso
}

const utcDateTimePattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?Z$/

export type ParsedUtcDateTime = {
  instant: Date
  hasNonZeroFractionalSeconds: boolean
}

export function minutesToMilliseconds(minutes: number): number {
  return minutes * 60 * 1000
}

export function parseUtcDateTimeWithFraction(value: string): ParsedUtcDateTime | null {
  const match = utcDateTimePattern.exec(value)
  if (!match) {
    return null
  }

  const [, year, month, day, hour, minute, second, fraction] = match
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return null
  }

  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day) ||
    date.getUTCHours() !== Number(hour) ||
    date.getUTCMinutes() !== Number(minute) ||
    date.getUTCSeconds() !== Number(second)
  ) {
    return null
  }

  return {
    instant: date,
    hasNonZeroFractionalSeconds: fraction !== undefined && /[1-9]/.test(fraction),
  }
}

export function isValidUtcDateTime(value: string): boolean {
  return parseUtcDateTimeWithFraction(value) !== null
}

export function parseUtcDateTime(value: string): Date | null {
  const parsed = parseUtcDateTimeWithFraction(value)
  if (!parsed || parsed.hasNonZeroFractionalSeconds) {
    return null
  }
  return parsed.instant
}
