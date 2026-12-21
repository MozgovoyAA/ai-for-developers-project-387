import { describe, expect, it } from 'vitest'

import { assertMatchesOpenApi } from '../test/openapi.js'
import { bookingInput, getSlots, meetingType, startTestServer } from '../test/support.js'

async function postBooking(baseUrl: string, body: unknown) {
  const response = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const parsed = await response.json()
  assertMatchesOpenApi('post', '/api/bookings', response.status, parsed)
  return { status: response.status, body: parsed }
}

async function postRawBooking(baseUrl: string, rawBody: string) {
  const response = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody,
  })
  const parsed = await response.json()
  assertMatchesOpenApi('post', '/api/bookings', response.status, parsed)
  return { status: response.status, body: parsed }
}

function slotStarts(
  result: { body: { data: { days: { date: string; slots: { start: string }[] }[] } } },
  date: string,
) {
  const day = result.body.data.days.find((item) => item.date === date)
  return (day?.slots ?? []).map((slot) => slot.start)
}

describe('POST /api/bookings', () => {
  it('создаёт Бронирование и возвращает 201 с серверными полями, обрезанными данными Гостя и UUID v4', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:05Z' })

    const result = await postBooking(baseUrl, bookingInput())

    expect(result.status).toBe(201)
    expect(result.body).toEqual({
      data: {
        id: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        ),
        meetingTypeId: 'intro-call',
        start: '2026-12-21T09:00:00Z',
        end: '2026-12-21T09:30:00Z',
        guest: {
          name: 'Анна Петрова',
          email: 'anna.petrova@example.com',
        },
        createdAt: '2026-12-20T09:00:05Z',
      },
    })
  })

  it('вычисляет end по длительности выбранного Типа встречи', async () => {
    const { baseUrl } = await startTestServer({
      meetingTypes: [
        meetingType({
          id: 'strategy-session',
          name: 'Стратегическая сессия',
          description: 'Глубокая работа над задачами',
          durationMinutes: 540,
        }),
      ],
    })

    const result = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'strategy-session',
        start: '2026-12-21T06:00:00Z',
      }),
    )

    expect(result.status).toBe(201)
    expect(result.body.data.end).toBe('2026-12-21T15:00:00Z')
    expect(result.body.data.meetingTypeId).toBe('strategy-session')
  })

  it('принимает start с суффиксом Z и нулевой дробной частью секунд', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:05Z' })

    const result = await postBooking(baseUrl, bookingInput({ start: '2026-12-21T09:00:00.000Z' }))

    expect(result.status).toBe(201)
    expect(result.body.data.start).toBe('2026-12-21T09:00:00Z')
    expect(result.body.data.end).toBe('2026-12-21T09:30:00Z')
  })

  it('сохраняет Бронирование: занятый Слот пропадает из календаря', async () => {
    const { baseUrl } = await startTestServer()

    const before = await getSlots(baseUrl, 'intro-call')
    const tomorrowBefore = before.body.data.days[1]
    expect(tomorrowBefore.slots[0]).toEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T06:30:00Z',
    })

    const created = await postBooking(baseUrl, bookingInput({ start: '2026-12-21T06:00:00Z' }))
    expect(created.status).toBe(201)

    const after = await getSlots(baseUrl, 'intro-call')
    const tomorrowAfter = after.body.data.days[1]
    const starts = tomorrowAfter.slots.map((slot: { start: string }) => slot.start)
    expect(starts).not.toContain('2026-12-21T06:00:00Z')
    expect(starts).not.toContain('2026-12-21T06:15:00Z')
    expect(starts).toContain('2026-12-21T06:30:00Z')
  })

  it('игнорирует переданные клиентом id, end, createdAt и неизвестные поля на всех уровнях', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:05Z' })

    const result = await postBooking(baseUrl, {
      id: 'client-id',
      meetingTypeId: 'intro-call',
      start: '2026-12-21T09:00:00Z',
      end: '2026-12-21T23:59:00Z',
      createdAt: '2000-01-01T00:00:00Z',
      extra: { nested: true },
      guest: {
        name: '  Анна Петрова  ',
        email: '  anna.petrova@example.com  ',
        phone: '+79990000000',
        unknown: 'ignored',
      },
    })

    expect(result.status).toBe(201)
    expect(result.body.data.id).not.toBe('client-id')
    expect(result.body.data.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    expect(result.body.data.end).toBe('2026-12-21T09:30:00Z')
    expect(result.body.data.createdAt).toBe('2026-12-20T09:00:05Z')
    expect(result.body.data.guest).toEqual({
      name: 'Анна Петрова',
      email: 'anna.petrova@example.com',
    })
    expect(result.body.data).not.toHaveProperty('extra')
    expect(result.body.data).not.toHaveProperty('phone')
  })

  it('проверяет границы полей после обрезки пробелов и не ограничивает алфавит имени', async () => {
    const { baseUrl } = await startTestServer()

    const valid = await postBooking(
      baseUrl,
      bookingInput({
        start: '2026-12-21T06:00:00Z',
        guest: {
          name: `  ${'Ли 123 '.repeat(15).slice(0, 100)}  `,
          email: `  ${'a'.repeat(245)}@x.ru  `,
        },
      }),
    )
    expect(valid.status).toBe(201)
    expect(valid.body.data.guest.name).toHaveLength(100)
    expect(valid.body.data.guest.email.length).toBeLessThanOrEqual(254)

    const invalid = await postBooking(
      baseUrl,
      bookingInput({
        start: '2026-12-21T06:00:00Z',
        guest: {
          name: `  ${'н'.repeat(101)}  `,
          email: `  ${'a'.repeat(250)}@x.ru  `,
        },
      }),
    )
    expect(invalid.status).toBe(422)
    expect(invalid.body.code).toBe('VALIDATION_ERROR')
    expect(Object.keys(invalid.body.fields).sort()).toEqual(['guest.email', 'guest.name'])
  })

  it('возвращает 400 INVALID_JSON для пустого и невалидного JSON', async () => {
    const { baseUrl } = await startTestServer()

    for (const rawBody of ['', '   ', '{', '{"meetingTypeId": }', '"unterminated']) {
      const result = await postRawBooking(baseUrl, rawBody)

      expect(result.status).toBe(400)
      expect(result.body).toEqual({
        code: 'INVALID_JSON',
        message: 'Тело запроса должно быть корректным JSON',
      })
    }
  })

  it('возвращает 422 VALIDATION_ERROR без fields для null и не-объекта в теле', async () => {
    const { baseUrl } = await startTestServer()

    for (const rawBody of ['null', '[]', '"text"', '42', 'true']) {
      const result = await postRawBooking(baseUrl, rawBody)

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Проверьте правильность заполнения полей',
      })
    }
  })

  it('возвращает 422 VALIDATION_ERROR со всеми обязательными полями для {}', async () => {
    const { baseUrl } = await startTestServer()

    const result = await postBooking(baseUrl, {})

    expect(result.status).toBe(422)
    expect(result.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте правильность заполнения полей',
      fields: {
        meetingTypeId: 'Поле обязательно для заполнения',
        start: 'Поле обязательно для заполнения',
        guest: 'Поле обязательно для заполнения',
      },
    })
  })

  it('сообщает об отсутствующем или неверном по типу guest по ключу guest, а о пустом guest — по guest.name и guest.email', async () => {
    const { baseUrl } = await startTestServer()

    const missingGuest = bookingInput({ guest: undefined })
    delete missingGuest.guest
    const missing = await postBooking(baseUrl, missingGuest)
    expect(missing.status).toBe(422)
    expect(missing.body.fields).toEqual({
      guest: 'Поле обязательно для заполнения',
    })

    for (const guest of [null, [], 'Анна', 42]) {
      const wrongType = await postBooking(baseUrl, bookingInput({ guest }))
      expect(wrongType.status).toBe(422)
      expect(wrongType.body.fields).toEqual({
        guest: 'Некорректный тип значения',
      })
    }

    const empty = await postBooking(baseUrl, bookingInput({ guest: {} }))
    expect(empty.status).toBe(422)
    expect(empty.body.fields).toEqual({
      'guest.name': 'Поле обязательно для заполнения',
      'guest.email': 'Поле обязательно для заполнения',
    })
  })

  it('возвращает ошибки типа для всех полей в одном ответе', async () => {
    const { baseUrl } = await startTestServer()

    const result = await postBooking(baseUrl, {
      meetingTypeId: 5,
      start: 5,
      guest: {
        name: 5,
        email: null,
      },
    })

    expect(result.status).toBe(422)
    expect(result.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте правильность заполнения полей',
      fields: {
        meetingTypeId: 'Некорректный тип значения',
        start: 'Некорректный тип значения',
        'guest.name': 'Некорректный тип значения',
        'guest.email': 'Некорректный тип значения',
      },
    })
  })

  it('собирает ошибки ограничений всех полей в одном ответе с русскими сообщениями', async () => {
    const { baseUrl } = await startTestServer()

    const result = await postBooking(baseUrl, {
      meetingTypeId: 'intro-call',
      start: '2026-12-21T09:00:00+03:00',
      guest: {
        name: '   ',
        email: 'not-an-email',
      },
    })

    expect(result.status).toBe(422)
    expect(result.body.code).toBe('VALIDATION_ERROR')
    expect(result.body.message).toBe('Проверьте правильность заполнения полей')
    expect(Object.keys(result.body.fields).sort()).toEqual(['guest.email', 'guest.name', 'start'])
    expect(result.body.fields.start).toBe('Поле имеет неверный формат')
    expect(result.body.fields['guest.email']).toBe('Поле имеет неверный формат')
    for (const message of Object.values(result.body.fields)) {
      expect(typeof message).toBe('string')
      expect(message).not.toBe('')
      expect(message).toMatch(/[А-Яа-яЁё]/)
    }
  })

  it('отклоняет start не в UTC с суффиксом Z и невалидную дату как VALIDATION_ERROR', async () => {
    const { baseUrl } = await startTestServer()

    for (const start of [
      '2026-12-21T09:00:00+03:00',
      '2026-12-21T09:00:00',
      '2026-02-30T09:00:00Z',
      'not-a-date',
      '2026-12-21 09:00:00Z',
    ]) {
      const result = await postBooking(baseUrl, bookingInput({ start }))

      expect(result.status).toBe(422)
      expect(result.body.code).toBe('VALIDATION_ERROR')
      expect(result.body.fields).toEqual({
        start: 'Поле имеет неверный формат',
      })
    }
  })

  it('возвращает 422 MEETING_TYPE_NOT_FOUND для неизвестного meetingTypeId', async () => {
    const { baseUrl } = await startTestServer()

    const result = await postBooking(
      baseUrl,
      bookingInput({ meetingTypeId: 'missing-type', start: '2026-12-21T06:00:00Z' }),
    )

    expect(result.status).toBe(422)
    expect(result.body).toEqual({
      code: 'MEETING_TYPE_NOT_FOUND',
      message: 'Тип встречи не найден',
    })
  })

  it('возвращает 422 SLOT_OUTSIDE_WINDOW для вчерашнего Слота и за границей 14 дней', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:00Z' })

    for (const start of ['2026-12-19T06:00:00Z', '2027-01-02T21:00:00Z', '2027-01-03T06:00:00Z']) {
      const result = await postBooking(baseUrl, bookingInput({ start }))

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'SLOT_OUTSIDE_WINDOW',
        message: 'Время начала вне окна записи',
      })
    }
  })

  it('возвращает 422 SLOT_OUTSIDE_WORKING_HOURS для Слота вне Рабочих часов', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'strategy-session',
          name: 'Стратегическая сессия',
          description: 'Глубокая работа над задачами',
          durationMinutes: 540,
        }),
      ],
    })

    for (const start of ['2026-12-21T05:52:00Z', '2026-12-21T14:45:00Z']) {
      const result = await postBooking(baseUrl, bookingInput({ start }))

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'SLOT_OUTSIDE_WORKING_HOURS',
        message: 'Слот не помещается в рабочие часы',
      })
    }

    const longMeeting = await postBooking(
      baseUrl,
      bookingInput({ meetingTypeId: 'strategy-session', start: '2026-12-21T06:15:00Z' }),
    )
    expect(longMeeting.status).toBe(422)
    expect(longMeeting.body.code).toBe('SLOT_OUTSIDE_WORKING_HOURS')
  })

  it('возвращает 422 SLOT_NOT_ON_GRID для старта не на сетке и ненулевых секунд или долей секунды', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:00Z' })

    for (const start of [
      '2026-12-21T06:07:00Z',
      '2026-12-21T06:00:30Z',
      '2026-12-21T06:00:00.500Z',
      '2026-12-21T06:00:00.0001Z',
    ]) {
      const result = await postBooking(baseUrl, bookingInput({ start }))

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'SLOT_NOT_ON_GRID',
        message: 'Время начала не соответствует сетке слотов',
      })
    }
  })

  it('возвращает 422 SLOT_IN_PAST для прошедшего и равного now Слота', async () => {
    const { baseUrl } = await startTestServer({ now: '2026-12-20T09:00:00Z' })

    for (const start of ['2026-12-20T08:45:00Z', '2026-12-20T09:00:00Z']) {
      const result = await postBooking(baseUrl, bookingInput({ start }))

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'SLOT_IN_PAST',
        message: 'Нельзя записаться на прошедшее время',
      })
    }
  })

  it('возвращает 409 SLOT_CONFLICT при пересечении Бронирования 10:00–11:00 запросом 10:30–11:00 и не создаёт второе Бронирование', async () => {
    const { baseUrl, bookings } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
      ],
    })

    const existing = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T07:00:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
      }),
    )
    expect(existing.status).toBe(201)

    const conflicting = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'intro-call',
        start: '2026-12-21T07:30:00Z',
        guest: { name: 'Анна Петрова', email: 'anna.petrova@example.com' },
      }),
    )

    expect(conflicting.status).toBe(409)
    expect(conflicting.body).toEqual({
      code: 'SLOT_CONFLICT',
      message: 'Выбранное время уже занято. Выберите другой свободный слот',
    })
    expect(bookings.listIntervals()).toHaveLength(1)
    expect(JSON.stringify(conflicting.body)).not.toContain('Иван Иванов')
    expect(JSON.stringify(conflicting.body)).not.toContain('ivan@example.com')
  })

  it('запрещает полное совпадение, частичное пересечение, вложение и пересечение разных Типов встреч', async () => {
    const { baseUrl, bookings } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
      ],
    })

    const existing = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T07:00:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
      }),
    )
    expect(existing.status).toBe(201)

    const cases = [
      { label: 'полное совпадение', meetingTypeId: 'hour-call', start: '2026-12-21T07:00:00Z' },
      {
        label: 'частичное пересечение слева',
        meetingTypeId: 'hour-call',
        start: '2026-12-21T06:45:00Z',
      },
      {
        label: 'частичное пересечение справа',
        meetingTypeId: 'hour-call',
        start: '2026-12-21T07:30:00Z',
      },
      {
        label: 'вложение короткой встречи в длинную',
        meetingTypeId: 'intro-call',
        start: '2026-12-21T07:15:00Z',
      },
      {
        label: 'пересечение Типов встреч разной длительности',
        meetingTypeId: 'intro-call',
        start: '2026-12-21T07:45:00Z',
      },
    ]

    for (const testCase of cases) {
      const result = await postBooking(
        baseUrl,
        bookingInput({
          meetingTypeId: testCase.meetingTypeId,
          start: testCase.start,
          guest: { name: 'Анна Петрова', email: 'anna.petrova@example.com' },
        }),
      )

      expect(result.status, testCase.label).toBe(409)
      expect(result.body, testCase.label).toEqual({
        code: 'SLOT_CONFLICT',
        message: 'Выбранное время уже занято. Выберите другой свободный слот',
      })
    }

    expect(bookings.listIntervals()).toHaveLength(1)
  })

  it('запрещает Бронирование, содержащее существующее Бронирование другого Типа встречи', async () => {
    const { baseUrl, bookings } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
      ],
    })

    const existing = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'intro-call',
        start: '2026-12-21T09:15:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
      }),
    )
    expect(existing.status).toBe(201)

    const containing = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T09:00:00Z',
        guest: { name: 'Анна Петрова', email: 'anna.petrova@example.com' },
      }),
    )

    expect(containing.status).toBe(409)
    expect(containing.body).toEqual({
      code: 'SLOT_CONFLICT',
      message: 'Выбранное время уже занято. Выберите другой свободный слот',
    })
    expect(bookings.listIntervals()).toHaveLength(1)
  })

  it('разрешает примыкание с обеих сторон', async () => {
    const { baseUrl, bookings } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
      ],
    })

    const existing = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T07:00:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
      }),
    )
    expect(existing.status).toBe(201)

    const before = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T06:00:00Z',
        guest: { name: 'Анна Петрова', email: 'anna.petrova@example.com' },
      }),
    )
    expect(before.status).toBe(201)
    expect(before.body.data.end).toBe('2026-12-21T07:00:00Z')

    const after = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'intro-call',
        start: '2026-12-21T08:00:00Z',
        guest: { name: 'Мария Смирнова', email: 'maria@example.com' },
      }),
    )
    expect(after.status).toBe(201)
    expect(after.body.data.start).toBe('2026-12-21T08:00:00Z')
    expect(bookings.listIntervals()).toHaveLength(3)
  })

  it('атомарно создаёт ровно одно Бронирование при двух одновременных запросах на один Слот', async () => {
    const { baseUrl, bookings } = await startTestServer({ now: '2026-12-20T09:00:00Z' })

    const results = await Promise.all([
      postBooking(
        baseUrl,
        bookingInput({ guest: { name: 'Анна Петрова', email: 'anna@example.com' } }),
      ),
      postBooking(
        baseUrl,
        bookingInput({ guest: { name: 'Мария Смирнова', email: 'maria@example.com' } }),
      ),
    ])

    const created = results.filter((result) => result.status === 201)
    const conflicts = results.filter((result) => result.status === 409)
    expect(created).toHaveLength(1)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].body).toEqual({
      code: 'SLOT_CONFLICT',
      message: 'Выбранное время уже занято. Выберите другой свободный слот',
    })
    expect(bookings.listIntervals()).toHaveLength(1)
  })

  it('атомарно создаёт ровно одно Бронирование при одновременных запросах разных Типов встреч на пересекающиеся интервалы', async () => {
    const { baseUrl, bookings } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
      ],
    })

    const results = await Promise.all([
      postBooking(
        baseUrl,
        bookingInput({ meetingTypeId: 'intro-call', start: '2026-12-21T07:00:00Z' }),
      ),
      postBooking(
        baseUrl,
        bookingInput({ meetingTypeId: 'hour-call', start: '2026-12-21T07:15:00Z' }),
      ),
    ])

    const created = results.filter((result) => result.status === 201)
    const conflicts = results.filter((result) => result.status === 409)
    expect(created).toHaveLength(1)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].body).toEqual({
      code: 'SLOT_CONFLICT',
      message: 'Выбранное время уже занято. Выберите другой свободный слот',
    })

    const overlap = await postBooking(baseUrl, bookingInput({ start: '2026-12-21T07:15:00Z' }))
    expect(overlap.status).toBe(409)
    expect(bookings.listIntervals()).toHaveLength(1)
  })

  it('убирает из календаря пересекающиеся Слоты для всех Типов встреч и оставляет примыкающие', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:00:00Z',
      meetingTypes: [
        meetingType(),
        meetingType({
          id: 'hour-call',
          name: 'Часовая встреча',
          description: 'Встреча длительностью один час',
          durationMinutes: 60,
        }),
        meetingType({
          id: 'short-call',
          name: 'Короткий звонок',
          description: 'Пятнадцатиминутный звонок',
          durationMinutes: 15,
        }),
      ],
    })

    const created = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'hour-call',
        start: '2026-12-21T07:00:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
      }),
    )
    expect(created.status).toBe(201)

    const introStarts = slotStarts(await getSlots(baseUrl, 'intro-call'), '2026-12-21')
    expect(introStarts).toContain('2026-12-21T06:30:00Z')
    expect(introStarts).toContain('2026-12-21T08:00:00Z')
    for (const start of [
      '2026-12-21T06:45:00Z',
      '2026-12-21T07:00:00Z',
      '2026-12-21T07:15:00Z',
      '2026-12-21T07:30:00Z',
      '2026-12-21T07:45:00Z',
    ]) {
      expect(introStarts).not.toContain(start)
    }

    const hourStarts = slotStarts(await getSlots(baseUrl, 'hour-call'), '2026-12-21')
    expect(hourStarts).toContain('2026-12-21T06:00:00Z')
    expect(hourStarts).toContain('2026-12-21T08:00:00Z')
    expect(hourStarts).toContain('2026-12-21T08:15:00Z')
    for (const start of [
      '2026-12-21T06:15:00Z',
      '2026-12-21T07:00:00Z',
      '2026-12-21T07:30:00Z',
      '2026-12-21T07:45:00Z',
    ]) {
      expect(hourStarts).not.toContain(start)
    }

    const shortStarts = slotStarts(await getSlots(baseUrl, 'short-call'), '2026-12-21')
    expect(shortStarts).toContain('2026-12-21T06:45:00Z')
    expect(shortStarts).toContain('2026-12-21T08:00:00Z')
    for (const start of ['2026-12-21T07:00:00Z', '2026-12-21T07:15:00Z', '2026-12-21T07:45:00Z']) {
      expect(shortStarts).not.toContain(start)
    }

    const second = await postBooking(
      baseUrl,
      bookingInput({
        meetingTypeId: 'intro-call',
        start: '2026-12-21T09:00:00Z',
        guest: { name: 'Мария Смирнова', email: 'maria@example.com' },
      }),
    )
    expect(second.status).toBe(201)

    const introAfter = slotStarts(await getSlots(baseUrl, 'intro-call'), '2026-12-21')
    expect(introAfter).toContain('2026-12-21T08:30:00Z')
    expect(introAfter).toContain('2026-12-21T09:30:00Z')
    expect(introAfter).not.toContain('2026-12-21T09:00:00Z')
    expect(introAfter).not.toContain('2026-12-21T09:15:00Z')

    const hourAfter = slotStarts(await getSlots(baseUrl, 'hour-call'), '2026-12-21')
    expect(hourAfter).toContain('2026-12-21T08:00:00Z')
    expect(hourAfter).toContain('2026-12-21T09:30:00Z')
    expect(hourAfter).not.toContain('2026-12-21T08:30:00Z')
    expect(hourAfter).not.toContain('2026-12-21T09:00:00Z')
  })

  it('соблюдает приоритет всех проверок', async () => {
    const { baseUrl } = await startTestServer({
      now: '2026-12-20T09:01:00Z',
      bookings: [
        {
          start: new Date('2026-12-19T00:00:00Z'),
          end: new Date('2026-12-23T00:00:00Z'),
        },
      ],
    })

    const invalidJson = await postRawBooking(baseUrl, '{')
    expect(invalidJson.status).toBe(400)
    expect(invalidJson.body.code).toBe('INVALID_JSON')

    const validationBeforeNotFound = await postBooking(
      baseUrl,
      bookingInput({ meetingTypeId: 'missing', guest: { name: '   ', email: 'bad' } }),
    )
    expect(validationBeforeNotFound.status).toBe(422)
    expect(validationBeforeNotFound.body.code).toBe('VALIDATION_ERROR')

    const validationBeforeSlot = await postBooking(
      baseUrl,
      bookingInput({ start: '2026-12-19T05:52:30Z', guest: { name: 'Анна', email: 'bad' } }),
    )
    expect(validationBeforeSlot.status).toBe(422)
    expect(validationBeforeSlot.body.code).toBe('VALIDATION_ERROR')

    const notFoundBeforeSlot = await postBooking(
      baseUrl,
      bookingInput({ meetingTypeId: 'missing', start: '2026-12-19T05:52:30Z' }),
    )
    expect(notFoundBeforeSlot.status).toBe(422)
    expect(notFoundBeforeSlot.body.code).toBe('MEETING_TYPE_NOT_FOUND')

    const windowBeforeWorking = await postBooking(
      baseUrl,
      bookingInput({ start: '2026-12-19T05:52:30Z' }),
    )
    expect(windowBeforeWorking.body.code).toBe('SLOT_OUTSIDE_WINDOW')

    const workingBeforeGridAndPast = await postBooking(
      baseUrl,
      bookingInput({ start: '2026-12-20T05:52:30Z' }),
    )
    expect(workingBeforeGridAndPast.body.code).toBe('SLOT_OUTSIDE_WORKING_HOURS')

    const gridBeforePast = await postBooking(
      baseUrl,
      bookingInput({ start: '2026-12-20T08:47:00Z' }),
    )
    expect(gridBeforePast.body.code).toBe('SLOT_NOT_ON_GRID')

    const past = await postBooking(baseUrl, bookingInput({ start: '2026-12-20T08:45:00Z' }))
    expect(past.status).toBe(422)
    expect(past.body.code).toBe('SLOT_IN_PAST')

    const conflict = await postBooking(baseUrl, bookingInput({ start: '2026-12-21T07:00:00Z' }))
    expect(conflict.status).toBe(409)
    expect(conflict.body).toEqual({
      code: 'SLOT_CONFLICT',
      message: 'Выбранное время уже занято. Выберите другой свободный слот',
    })
  })
})
