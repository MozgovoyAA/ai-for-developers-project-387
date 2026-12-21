import type { ZodType } from 'zod'

import type { ErrorResponse } from '../generated/models.js'

export const validationMessages = {
  invalidJson: 'Тело запроса должно быть корректным JSON',
  validationError: 'Проверьте правильность заполнения полей',
  required: 'Поле обязательно для заполнения',
  invalidType: 'Некорректный тип значения',
  invalidFormat: 'Поле имеет неверный формат',
  invalidValue: 'Некорректное значение поля',
  meetingTypeAlreadyExists: 'Тип встречи с таким id уже существует',
  meetingTypeNotFound: 'Тип встречи не найден',
  slotOutsideWindow: 'Время начала вне окна записи',
  slotOutsideWorkingHours: 'Слот не помещается в рабочие часы',
  slotNotOnGrid: 'Время начала не соответствует сетке слотов',
  slotInPast: 'Нельзя записаться на прошедшее время',
  slotConflict: 'Выбранное время уже занято. Выберите другой свободный слот',
} as const

export type FieldConstraint = {
  path: string
  isValid: (value: unknown) => boolean
  message?: string
}

type ValidationIssue = {
  code: string
  path: PropertyKey[]
  origin?: string
  minimum?: number
  maximum?: number
}

type ValidationOutcome<T> = { ok: true; data: T } | { ok: false; error: ErrorResponse }

type RequestValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 422; error: ErrorResponse }

export function createErrorResponse(
  code: ErrorResponse['code'],
  message: string,
  fields?: Record<string, string>,
): ErrorResponse {
  return fields ? { code, message, fields } : { code, message }
}

export function parseJsonBody(rawBody: string): ValidationOutcome<unknown> {
  if (rawBody.trim() === '') {
    return {
      ok: false,
      error: createErrorResponse('INVALID_JSON', validationMessages.invalidJson),
    }
  }

  try {
    return { ok: true, data: JSON.parse(rawBody) }
  } catch {
    return {
      ok: false,
      error: createErrorResponse('INVALID_JSON', validationMessages.invalidJson),
    }
  }
}

export async function parseAndValidateJsonBody<T>(
  request: { text(): Promise<string> },
  schema: ZodType<T>,
  options: { trimFields?: readonly string[]; constraints?: readonly FieldConstraint[] } = {},
): Promise<RequestValidationResult<T>> {
  const parsedBody = parseJsonBody(await request.text())
  if (!parsedBody.ok) {
    return { ...parsedBody, status: 400 }
  }

  const validatedBody = validateRequestBody(schema, parsedBody.data, options)
  if (!validatedBody.ok) {
    return { ...validatedBody, status: 422 }
  }

  return validatedBody
}

export function validateRequestBody<T>(
  schema: ZodType<T>,
  value: unknown,
  options: { trimFields?: readonly string[]; constraints?: readonly FieldConstraint[] } = {},
): ValidationOutcome<T> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {
      ok: false,
      error: createErrorResponse('VALIDATION_ERROR', validationMessages.validationError),
    }
  }

  const preparedValue = prepareObject(value as Record<string, unknown>, options.trimFields)
  const result = schema.safeParse(preparedValue)
  const issues = result.success ? [] : (result.error.issues as ValidationIssue[])
  const fields = collectFields(issues, preparedValue, options.constraints)

  if (Object.keys(fields).length === 0) {
    if (result.success) {
      return { ok: true, data: result.data }
    }
    return {
      ok: false,
      error: createErrorResponse('VALIDATION_ERROR', validationMessages.validationError),
    }
  }

  return {
    ok: false,
    error: createErrorResponse('VALIDATION_ERROR', validationMessages.validationError, fields),
  }
}

function prepareObject(value: Record<string, unknown>, trimFields?: readonly string[]) {
  if (!trimFields || trimFields.length === 0) {
    return value
  }

  const prepared = { ...value }
  for (const field of trimFields) {
    trimAtPath(prepared, field.split('.'))
  }
  return prepared
}

function trimAtPath(target: Record<string, unknown>, path: readonly string[]) {
  const [head, ...rest] = path
  const value = target[head]
  if (rest.length === 0) {
    if (typeof value === 'string') {
      target[head] = value.trim()
    }
    return
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return
  }

  const child = { ...(value as Record<string, unknown>) }
  trimAtPath(child, rest)
  target[head] = child
}

function collectFields(
  issues: ValidationIssue[],
  input: Record<string, unknown>,
  constraints?: readonly FieldConstraint[],
) {
  const fields = new Map<string, { priority: number; message: string }>()

  for (const issue of issues) {
    const field = issue.path.map(String).join('.')
    if (field === '') {
      continue
    }

    const isMissing =
      issue.code === 'invalid_type' && getValueAtPath(input, issue.path) === undefined
    const priority = isMissing ? 0 : issue.code === 'invalid_type' ? 1 : 2
    const message = fieldMessage(issue, isMissing)
    const existing = fields.get(field)

    if (!existing || priority < existing.priority) {
      fields.set(field, { priority, message })
    }
  }

  for (const constraint of constraints ?? []) {
    if (fields.has(constraint.path)) {
      continue
    }
    const constraintValue = getValueAtPath(input, constraint.path.split('.'))
    if (!constraint.isValid(constraintValue)) {
      fields.set(constraint.path, {
        priority: 2,
        message: constraint.message ?? validationMessages.invalidFormat,
      })
    }
  }

  return Object.fromEntries([...fields].map(([field, { message }]) => [field, message]))
}

function getValueAtPath(value: unknown, path: PropertyKey[]): unknown {
  let current: unknown = value
  for (const segment of path) {
    if (typeof current !== 'object' || current === null) {
      return undefined
    }
    current = (current as Record<PropertyKey, unknown>)[segment]
  }
  return current
}

function fieldMessage(issue: ValidationIssue, isMissing: boolean) {
  if (isMissing) {
    return validationMessages.required
  }

  if (issue.code === 'invalid_type') {
    return validationMessages.invalidType
  }

  if (issue.code === 'too_small') {
    return issue.origin === 'string'
      ? `Длина поля должна быть не меньше ${issue.minimum} символов`
      : `Значение должно быть не меньше ${issue.minimum}`
  }

  if (issue.code === 'too_big') {
    return issue.origin === 'string'
      ? `Длина поля должна быть не больше ${issue.maximum} символов`
      : `Значение должно быть не больше ${issue.maximum}`
  }

  if (issue.code === 'invalid_format') {
    return validationMessages.invalidFormat
  }

  return validationMessages.invalidValue
}
