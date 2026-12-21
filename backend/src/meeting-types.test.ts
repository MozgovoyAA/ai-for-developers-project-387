import { beforeEach, describe, expect, it } from 'vitest'

import { assertMatchesOpenApi } from '../test/openapi.js'
import { startTestServer } from '../test/support.js'

let baseUrl: string

beforeEach(async () => {
  ;({ baseUrl } = await startTestServer({ meetingTypes: [] }))
})

function url(route: string) {
  return `${baseUrl}${route}`
}

async function postMeetingType(body: unknown) {
  const response = await fetch(url('/api/meeting-types'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  assertMatchesOpenApi('post', '/api/meeting-types', response.status, await response.clone().json())
  return { status: response.status, body: await response.json() }
}

async function postRawMeetingType(rawBody: string) {
  const response = await fetch(url('/api/meeting-types'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody,
  })
  assertMatchesOpenApi('post', '/api/meeting-types', response.status, await response.clone().json())
  return { status: response.status, body: await response.json() }
}

async function getMeetingTypes() {
  const response = await fetch(url('/api/meeting-types'))
  assertMatchesOpenApi('get', '/api/meeting-types', response.status, await response.clone().json())
  return { status: response.status, body: await response.json() }
}

function meetingTypeInput(overrides: Record<string, unknown> = {}) {
  return {
    id: 'intro-call',
    name: '  Знакомство  ',
    description: '  Короткий звонок для знакомства  ',
    durationMinutes: 30,
    ...overrides,
  }
}

describe('POST /api/meeting-types', () => {
  it('создаёт Тип встречи, обрезает name и description и возвращает 201', async () => {
    const result = await postMeetingType(meetingTypeInput())

    expect(result.status).toBe(201)
    expect(result.body).toEqual({
      data: {
        id: 'intro-call',
        name: 'Знакомство',
        description: 'Короткий звонок для знакомства',
        durationMinutes: 30,
      },
    })
  })

  it('возвращает 409 MEETING_TYPE_ALREADY_EXISTS при повторном id', async () => {
    await postMeetingType(meetingTypeInput())

    const result = await postMeetingType(meetingTypeInput({ name: 'Другое название' }))

    expect(result.status).toBe(409)
    expect(result.body).toEqual({
      code: 'MEETING_TYPE_ALREADY_EXISTS',
      message: 'Тип встречи с таким id уже существует',
    })
  })

  it('возвращает 400 INVALID_JSON для пустого и невалидного JSON', async () => {
    for (const rawBody of ['', '   ', '{', '{"id": }']) {
      const result = await postRawMeetingType(rawBody)

      expect(result.status).toBe(400)
      expect(result.body).toEqual({
        code: 'INVALID_JSON',
        message: 'Тело запроса должно быть корректным JSON',
      })
    }
  })

  it('возвращает 422 VALIDATION_ERROR без fields для null и не-объекта в теле', async () => {
    for (const rawBody of ['null', '[]', '"text"', '42', 'true']) {
      const result = await postRawMeetingType(rawBody)

      expect(result.status).toBe(422)
      expect(result.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Проверьте правильность заполнения полей',
      })
    }
  })

  it('возвращает 422 VALIDATION_ERROR со всеми обязательными полями для {}', async () => {
    const result = await postMeetingType({})

    expect(result.status).toBe(422)
    expect(result.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте правильность заполнения полей',
      fields: {
        id: 'Поле обязательно для заполнения',
        name: 'Поле обязательно для заполнения',
        description: 'Поле обязательно для заполнения',
        durationMinutes: 'Поле обязательно для заполнения',
      },
    })
  })

  it('возвращает 422 VALIDATION_ERROR с ошибками типа для всех полей', async () => {
    const result = await postMeetingType({
      id: 5,
      name: 5,
      description: null,
      durationMinutes: '30',
    })

    expect(result.status).toBe(422)
    expect(result.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте правильность заполнения полей',
      fields: {
        id: 'Некорректный тип значения',
        name: 'Некорректный тип значения',
        description: 'Некорректный тип значения',
        durationMinutes: 'Некорректный тип значения',
      },
    })
  })

  it('собирает ошибки ограничений всех полей в одном ответе', async () => {
    const result = await postMeetingType({
      id: 'Bad ID',
      name: '   ',
      description: 'x'.repeat(1001),
      durationMinutes: 541,
    })

    expect(result.status).toBe(422)
    expect(result.body.code).toBe('VALIDATION_ERROR')
    expect(result.body.message).toBe('Проверьте правильность заполнения полей')
    expect(Object.keys(result.body.fields).sort()).toEqual([
      'description',
      'durationMinutes',
      'id',
      'name',
    ])
    for (const message of Object.values(result.body.fields)) {
      expect(typeof message).toBe('string')
      expect(message).not.toBe('')
      expect(message).toMatch(/[А-Яа-яЁё]/)
    }
  })

  it('проверяет границы полей после обрезки пробелов', async () => {
    const valid = await postMeetingType(
      meetingTypeInput({
        id: 'max-values',
        name: `  ${'н'.repeat(100)}  `,
        description: `  ${'о'.repeat(1000)}  `,
        durationMinutes: 540,
      }),
    )
    expect(valid.status).toBe(201)
    expect(valid.body.data.name).toBe('н'.repeat(100))
    expect(valid.body.data.description).toBe('о'.repeat(1000))

    const invalid = await postMeetingType(
      meetingTypeInput({
        id: 'too-long',
        name: `  ${'н'.repeat(101)}  `,
        description: `  ${'о'.repeat(1001)}  `,
        durationMinutes: 1.5,
      }),
    )
    expect(invalid.status).toBe(422)
    expect(Object.keys(invalid.body.fields).sort()).toEqual([
      'description',
      'durationMinutes',
      'name',
    ])
  })

  it('игнорирует неизвестные поля и не возвращает их', async () => {
    const result = await postMeetingType({
      ...meetingTypeInput({ id: 'with-extra' }),
      unknown: 'ignored',
      nested: { secret: true },
    })

    expect(result.status).toBe(201)
    expect(result.body).toEqual({
      data: {
        id: 'with-extra',
        name: 'Знакомство',
        description: 'Короткий звонок для знакомства',
        durationMinutes: 30,
      },
    })
  })

  it('соблюдает приоритет: INVALID_JSON → VALIDATION_ERROR → конфликт id', async () => {
    const existing = await postMeetingType(meetingTypeInput())
    expect(existing.status).toBe(201)

    const invalidJson = await postRawMeetingType('{')
    expect(invalidJson.status).toBe(400)

    const validationBeforeConflict = await postMeetingType(meetingTypeInput({ name: '   ' }))
    expect(validationBeforeConflict.status).toBe(422)
    expect(validationBeforeConflict.body.code).toBe('VALIDATION_ERROR')
  })
})

describe('GET /api/meeting-types', () => {
  it('возвращает пустой список в конверте data', async () => {
    const result = await getMeetingTypes()

    expect(result.status).toBe(200)
    expect(result.body).toEqual({ data: [] })
  })

  it('возвращает созданные Типы встреч, отсортированные по name с русской локалью, затем по id', async () => {
    const inputs = [
      meetingTypeInput({ id: 'apple', name: 'Яблоко', description: 'Первое описание' }),
      meetingTypeInput({
        id: 'strategy',
        name: 'Стратегическая сессия',
        description: 'Второе описание',
        durationMinutes: 540,
      }),
      meetingTypeInput({ id: 'meeting-b', name: 'Знакомство', description: 'Третье описание' }),
      meetingTypeInput({ id: 'watermelon', name: 'Арбуз', description: 'Четвёртое описание' }),
      meetingTypeInput({ id: 'meeting-a', name: 'Знакомство', description: 'Пятое описание' }),
    ]
    for (const input of inputs) {
      expect((await postMeetingType(input)).status).toBe(201)
    }

    const result = await getMeetingTypes()

    expect(result.status).toBe(200)
    expect(result.body.data.map((item: { id: string }) => item.id)).toEqual([
      'watermelon',
      'meeting-a',
      'meeting-b',
      'strategy',
      'apple',
    ])
    expect(result.body).toEqual({
      data: [
        {
          id: 'watermelon',
          name: 'Арбуз',
          description: 'Четвёртое описание',
          durationMinutes: 30,
        },
        {
          id: 'meeting-a',
          name: 'Знакомство',
          description: 'Пятое описание',
          durationMinutes: 30,
        },
        {
          id: 'meeting-b',
          name: 'Знакомство',
          description: 'Третье описание',
          durationMinutes: 30,
        },
        {
          id: 'strategy',
          name: 'Стратегическая сессия',
          description: 'Второе описание',
          durationMinutes: 540,
        },
        {
          id: 'apple',
          name: 'Яблоко',
          description: 'Первое описание',
          durationMinutes: 30,
        },
      ],
    })
  })
})

describe('Корень композиции', () => {
  it('GET /health возвращает статус ok', async () => {
    const response = await fetch(url('/health'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('возвращает 404 с плоской ошибкой JSON для неизвестного API-маршрута', async () => {
    const response = await fetch(url('/api/unknown'))
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      code: 'NOT_FOUND',
      message: 'Маршрут не найден',
    })
  })
})
