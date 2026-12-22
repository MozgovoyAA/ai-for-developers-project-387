import { appendFileSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const COMMAND_PREFIX = 'opencode cmd pr #'

export function collectWorkflowRuns(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Unexpected workflow runs API response: expected non-empty array of pages')
  }
  const runs = []
  for (const page of data) {
    if (!page || typeof page !== 'object' || !Array.isArray(page.workflow_runs)) {
      throw new Error('Unexpected workflow runs API response: page has no workflow_runs array')
    }
    runs.push(...page.workflow_runs)
  }
  for (const run of runs) {
    if (
      !run ||
      typeof run !== 'object' ||
      Array.isArray(run) ||
      run.id === undefined ||
      run.id === null ||
      typeof run.event !== 'string' ||
      typeof run.display_title !== 'string' ||
      typeof run.status !== 'string' ||
      !Number.isInteger(Number(run.run_attempt)) ||
      Number(run.run_attempt) < 1
    ) {
      throw new Error('Unexpected workflow runs API response: invalid run object')
    }
  }
  return runs
}

export function isBudgetRunTitle(displayTitle, prNumber) {
  if (typeof displayTitle !== 'string') return false
  const prefix = `${COMMAND_PREFIX}${Number(prNumber)}`
  return displayTitle === prefix || displayTitle.startsWith(`${prefix} `)
}

export function evaluateBudget({ runs, prNumber, limit, currentRunId, currentRunAttempt }) {
  const pr = Number(prNumber)
  const maxAttempts = Number(limit)
  const attempt = Number(currentRunAttempt)
  if (!Number.isInteger(pr) || pr <= 0) throw new Error('Invalid PR number')
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new Error('Invalid limit')
  if (!Number.isInteger(attempt) || attempt < 1) throw new Error('Invalid run attempt')

  const currentId = String(currentRunId ?? '')
  let priorAttempts = 0
  let effectiveCurrentAttempt = attempt

  for (const run of collectWorkflowRuns(runs)) {
    if (String(run.id ?? '') === currentId) {
      // For an unfinished rerun the API exposes one current run with
      // run_attempt > 1; its earlier attempts are part of this count.
      const currentRunAttempt = Number(run.run_attempt ?? 1)
      if (Number.isInteger(currentRunAttempt) && currentRunAttempt > effectiveCurrentAttempt) {
        effectiveCurrentAttempt = currentRunAttempt
      }
      continue
    }
    if (!['issue_comment', 'pull_request_review_comment'].includes(run.event)) continue
    if (!isBudgetRunTitle(run.display_title, pr)) continue

    const status = typeof run.status === 'string' ? run.status : 'completed'
    const runAttempt = Number(run.run_attempt ?? 1)
    if (!Number.isInteger(runAttempt) || runAttempt < 1) continue

    if (status !== 'completed') {
      // A queued or otherwise unfinished run with run_attempt > 1 already
      // has run_attempt - 1 completed previous attempts. An unfinished first
      // attempt (run_attempt == 1) does not consume a budget slot yet.
      priorAttempts += runAttempt - 1
      continue
    }

    priorAttempts += runAttempt
  }

  // The current attempt is already part of the run history. Three allowed
  // commands with a limit of three mean attempt 3 is allowed and attempt 4 is not.
  const totalWithCurrent = priorAttempts + effectiveCurrentAttempt
  const usedBefore = priorAttempts + effectiveCurrentAttempt - 1

  return {
    allowed: totalWithCurrent <= maxAttempts,
    usedBefore,
    totalWithCurrent,
    priorAttempts,
    limit: maxAttempts,
    prNumber: pr,
  }
}

function parseArgs(argv) {
  const args = {}
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index]
    if (!raw.startsWith('--')) throw new Error(`Unexpected argument: ${raw}`)
    const equalIndex = raw.indexOf('=')
    if (equalIndex !== -1) {
      args[raw.slice(2, equalIndex)] = raw.slice(equalIndex + 1)
      continue
    }
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Missing value for ${raw}`)
    }
    args[raw.slice(2)] = value
    index += 1
  }
  return args
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const runsPath = args.runs
  const outputPath = args['github-output'] || process.env.GITHUB_OUTPUT
  if (!runsPath || !outputPath) {
    throw new Error(
      'Usage: agent-budget.mjs --runs FILE --pr N --limit N --run-id ID --run-attempt N --github-output FILE',
    )
  }

  let runs
  try {
    runs = JSON.parse(readFileSync(runsPath, 'utf8'))
  } catch {
    throw new Error('Cannot read workflow runs JSON')
  }

  // evaluateBudget validates the API response structure and fails closed
  // with a nonzero exit status for unexpected data.
  const result = evaluateBudget({
    runs,
    prNumber: args.pr,
    limit: args.limit,
    currentRunId: args['run-id'],
    currentRunAttempt: args['run-attempt'],
  })

  appendFileSync(
    outputPath,
    [
      `allowed=${result.allowed}`,
      `used_before=${result.usedBefore}`,
      `attempts_with_current=${result.totalWithCurrent}`,
      `limit=${result.limit}`,
      '',
    ].join('\n'),
  )
  console.log(
    `Budget: allowed=${result.allowed} used_before=${result.usedBefore} attempts_with_current=${result.totalWithCurrent} limit=${result.limit}`,
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Budget check failed')
    process.exit(1)
  }
}
