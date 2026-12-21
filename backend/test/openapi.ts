import { readFileSync } from 'node:fs'
import path from 'node:path'

import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import { parse } from 'yaml'

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

type OpenApiDocument = {
  paths: Record<
    string,
    Record<
      string,
      { responses: Record<string, { content?: Record<string, { schema?: unknown }> }> }
    >
  >
}

const root = path.resolve(import.meta.dirname, '../..')
const document = parse(
  readFileSync(path.join(root, 'contract/generated/@typespec/openapi3/openapi.yaml'), 'utf8'),
) as OpenApiDocument

const ajv = new Ajv({ strict: false, allErrors: true })
addFormats(ajv)
ajv.addSchema({ ...document, $id: 'openapi' })

const validators = new Map<string, ReturnType<typeof ajv.compile>>()

export function assertMatchesOpenApi(
  method: HttpMethod,
  route: string,
  status: number,
  body: unknown,
) {
  const schema =
    document.paths[route]?.[method]?.responses[String(status)]?.content?.['application/json']
      ?.schema

  if (!schema) {
    throw new Error(
      `OpenAPI не описывает JSON-ответ ${status} для ${method.toUpperCase()} ${route}`,
    )
  }

  const cacheKey = `${method} ${route} ${status}`
  let validate = validators.get(cacheKey)
  if (!validate) {
    validate = ajv.compile({
      $ref: `openapi#/paths/${escapePointer(route)}/${method}/responses/${status}/content/application~1json/schema`,
    })
    validators.set(cacheKey, validate)
  }

  if (!validate(body)) {
    throw new Error(
      `Ответ ${status} для ${method.toUpperCase()} ${route} не соответствует OpenAPI: ${JSON.stringify(validate.errors, null, 2)}\nТело: ${JSON.stringify(body)}`,
    )
  }
}

function escapePointer(value: string) {
  return value.replaceAll('~', '~0').replaceAll('/', '~1')
}
