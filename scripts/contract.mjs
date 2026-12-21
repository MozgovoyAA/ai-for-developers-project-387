import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { parse } from 'yaml'

const root = path.resolve(import.meta.dirname, '..')
const managedDirs = ['contract/generated', 'frontend/src/generated', 'backend/src/generated']
const handlersDir = 'backend/src/handlers'
const openApiFile = 'openapi.yaml'
const openApiEmitterDir = '@typespec/openapi3'
const tempOutputArg = '--output-dir'

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
  })

  if (result.error) {
    throw result.error
  }

  if (result.status !== 0) {
    throw new Error(`Команда ${command} ${args.join(' ')} завершилась с кодом ${result.status}`)
  }
}

function camelCase(value) {
  return value
    .replace(/(?:^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, character) => character.toUpperCase())
    .replace(/^[A-Z]/, (character) => character.toLowerCase())
}

function listFiles(directory) {
  const files = new Map()
  if (!existsSync(directory)) {
    return files
  }

  const visit = (current) => {
    for (const entry of readdirSync(current)) {
      const absolutePath = path.join(current, entry)
      const stats = statSync(absolutePath)
      if (stats.isDirectory()) {
        visit(absolutePath)
      } else {
        const relativePath = path.relative(root, absolutePath)
        files.set(relativePath, readFileSync(absolutePath))
      }
    }
  }

  visit(directory)
  return files
}

function snapshotManagedDirs() {
  const snapshot = new Map()
  for (const directory of managedDirs) {
    for (const [filePath, content] of listFiles(path.join(root, directory))) {
      snapshot.set(filePath, content)
    }
  }
  return snapshot
}

function restoreSnapshot(snapshot) {
  for (const directory of managedDirs) {
    rmSync(path.join(root, directory), { recursive: true, force: true })
  }

  for (const [filePath, content] of snapshot) {
    const absolutePath = path.join(root, filePath)
    mkdirSync(path.dirname(absolutePath), { recursive: true })
    writeFileSync(absolutePath, content)
  }
}

function checkPreflight(openApiPath) {
  const document = parse(readFileSync(openApiPath, 'utf8'))
  const operationIds = []

  for (const pathItem of Object.values(document.paths ?? {})) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete', 'options', 'head']) {
      const operation = pathItem?.[method]
      if (operation) {
        if (!operation.operationId) {
          throw new Error(`У операции ${method.toUpperCase()} нет operationId`)
        }
        operationIds.push(operation.operationId)
      }
    }
  }

  const missing = operationIds
    .map((operationId) => path.posix.join(handlersDir, `${camelCase(operationId)}.ts`))
    .filter((handlerPath) => !existsSync(path.join(root, handlerPath)))

  if (missing.length > 0) {
    throw new Error(
      `Не найдены рукописные обработчики для операций:\n${missing.map((file) => `- ${file}`).join('\n')}`,
    )
  }
}

function generateArtifacts() {
  const tempOutput = mkdtempSync(path.join(tmpdir(), 'calendar-calls-contract-'))

  try {
    run('npx', [
      '--no-install',
      'tsp',
      'compile',
      'contract/main.tsp',
      '--emit',
      '@typespec/openapi3',
      tempOutputArg,
      tempOutput,
      '--option',
      `@typespec/openapi3.output-file=${openApiFile}`,
    ])

    const emittedOpenApi = path.join(tempOutput, openApiEmitterDir, openApiFile)
    if (!existsSync(emittedOpenApi)) {
      throw new Error(`TypeSpec не создал ${openApiEmitterDir}/${openApiFile}`)
    }

    checkPreflight(emittedOpenApi)

    for (const directory of managedDirs) {
      rmSync(path.join(root, directory), { recursive: true, force: true })
    }

    const targetOpenApiDir = path.join(root, 'contract/generated', openApiEmitterDir)
    cpSync(path.dirname(emittedOpenApi), targetOpenApiDir, { recursive: true })

    run('npx', ['--no-install', 'orval', '--config', 'contract/orval.config.ts'])
    run('npx', [
      '--no-install',
      'oxfmt',
      ...managedDirs.filter((directory) => existsSync(path.join(root, directory))),
    ])
  } finally {
    rmSync(tempOutput, { recursive: true, force: true })
  }
}

function check() {
  const before = snapshotManagedDirs()

  try {
    generateArtifacts()
  } catch (error) {
    restoreSnapshot(before)
    throw error
  }

  const after = snapshotManagedDirs()
  const added = []
  const removed = []
  const changed = []

  for (const [filePath, content] of after) {
    if (!before.has(filePath)) {
      added.push(filePath)
    } else if (!before.get(filePath).equals(content)) {
      changed.push(filePath)
    }
  }

  for (const filePath of before.keys()) {
    if (!after.has(filePath)) {
      removed.push(filePath)
    }
  }

  if (added.length > 0 || removed.length > 0 || changed.length > 0) {
    restoreSnapshot(before)
    const details = [
      ...changed.map((file) => `изменён: ${file}`),
      ...added.map((file) => `новый: ${file}`),
      ...removed.map((file) => `удалён: ${file}`),
    ]
    throw new Error(
      `Сгенерированные артефакты отличаются от сохранённых в репозитории:\n${details.map((line) => `- ${line}`).join('\n')}`,
    )
  }
}

const mode = process.argv[2]

try {
  if (mode === 'generate') {
    generateArtifacts()
  } else if (mode === 'check') {
    check()
  } else {
    throw new Error('Использование: node scripts/contract.mjs <generate|check>')
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
