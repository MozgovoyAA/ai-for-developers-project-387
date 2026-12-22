import assert from 'node:assert/strict'
import test from 'node:test'

import { collectWorkflowRuns, evaluateBudget } from './agent-budget.mjs'

const PR = 42

function commandRun(id, overrides = {}) {
  return {
    id,
    event: 'issue_comment',
    display_title: `opencode cmd pr #${PR}`,
    status: 'completed',
    conclusion: 'success',
    run_attempt: 1,
    ...overrides,
  }
}

function evaluate(runs, overrides = {}) {
  return evaluateBudget({
    runs: [{ workflow_runs: runs }],
    prNumber: PR,
    limit: 3,
    currentRunId: 1000,
    currentRunAttempt: 1,
    ...overrides,
  })
}

test('limit 3 allows exactly three commands and blocks the fourth', () => {
  assert.equal(evaluate([], { currentRunId: 1 }).allowed, true)
  assert.equal(evaluate([commandRun(1)], { currentRunId: 2 }).allowed, true)
  assert.equal(evaluate([commandRun(1), commandRun(2)], { currentRunId: 3 }).allowed, true)

  const fourth = evaluate([commandRun(1), commandRun(2), commandRun(3)], { currentRunId: 4 })
  assert.equal(fourth.allowed, false)
  assert.equal(fourth.usedBefore, 3)
  assert.equal(fourth.totalWithCurrent, 4)
})

test('the current run in the history is counted once', () => {
  const result = evaluate([commandRun(1000)], {
    currentRunId: 1000,
    currentRunAttempt: 1,
  })
  assert.equal(result.priorAttempts, 0)
  assert.equal(result.totalWithCurrent, 1)
  assert.equal(result.allowed, true)
})

test('ordinary, invalid command, bot, issue and other PR runs do not consume the PR budget', () => {
  const runs = [
    commandRun(1, { display_title: `opencode skip pr #${PR}` }),
    commandRun(2, { display_title: 'opencode skip pr #42' }),
    commandRun(3, { display_title: 'opencode cmd issue #42' }),
    commandRun(4, { display_title: 'opencode cmd pr #420' }),
    commandRun(5, { display_title: 'opencode cmd pr #4' }),
    commandRun(6, { display_title: `opencode cmd pr #${PR}`, event: 'issues' }),
    commandRun(7, { display_title: `opencode cmd pr #${PR}`, event: 'pull_request' }),
    commandRun(8, { display_title: 'opencode cmd pr #43' }),
  ]

  const result = evaluate(runs, { currentRunId: 9 })
  assert.equal(result.priorAttempts, 0)
  assert.equal(result.allowed, true)
})

test('both PR comment event types are counted', () => {
  const result = evaluate(
    [commandRun(1), commandRun(2, { event: 'pull_request_review_comment' }), commandRun(3)],
    { currentRunId: 4 },
  )
  assert.equal(result.allowed, false)
  assert.equal(result.usedBefore, 3)
})

test('Re-run attempts consume the budget', () => {
  const rerunAllowed = evaluate([], { currentRunId: 10, currentRunAttempt: 2 })
  assert.equal(rerunAllowed.allowed, true)
  assert.equal(rerunAllowed.usedBefore, 1)
  assert.equal(rerunAllowed.totalWithCurrent, 2)

  const rerunBlocked = evaluate([], {
    currentRunId: 10,
    currentRunAttempt: 4,
  })
  assert.equal(rerunBlocked.allowed, false)

  const completedRerun = evaluate([commandRun(1, { run_attempt: 2 })], {
    currentRunId: 2,
  })
  assert.equal(completedRerun.priorAttempts, 2)
  assert.equal(completedRerun.allowed, true)
  assert.equal(
    evaluate([commandRun(1, { run_attempt: 2 }), commandRun(2)], { currentRunId: 3 }).allowed,
    false,
  )
})

test('cancelled and timed out completed runs consume the budget', () => {
  const runs = [
    commandRun(1, { status: 'completed', conclusion: 'cancelled' }),
    commandRun(2, { status: 'completed', conclusion: 'timed_out' }),
    commandRun(3, { status: 'completed', conclusion: 'failure' }),
  ]
  const result = evaluate(runs, { currentRunId: 4 })
  assert.equal(result.allowed, false)
  assert.equal(result.priorAttempts, 3)
})

test('queued or otherwise unfinished parallel runs do not consume the budget before completion', () => {
  const runs = [
    commandRun(1),
    commandRun(2, { status: 'queued', conclusion: null }),
    commandRun(3, { status: 'waiting', conclusion: null }),
    commandRun(4, { status: 'in_progress', conclusion: null }),
  ]
  const current = evaluate(runs, { currentRunId: 5 })
  assert.equal(current.priorAttempts, 1)
  assert.equal(current.allowed, true)

  const afterStart = evaluate(
    [
      commandRun(1),
      commandRun(2, { status: 'completed', conclusion: 'success' }),
      commandRun(3, { status: 'completed', conclusion: 'success' }),
      commandRun(4, { status: 'completed', conclusion: 'success' }),
    ],
    { currentRunId: 5 },
  )
  assert.equal(afterStart.allowed, false)
})

test('different PR numbers are isolated', () => {
  const runs = [
    commandRun(1),
    commandRun(2),
    commandRun(3),
    commandRun(4, { display_title: 'opencode cmd pr #420' }),
  ]
  assert.equal(evaluate(runs, { currentRunId: 5, prNumber: 43 }).allowed, true)
  assert.equal(evaluate(runs, { currentRunId: 5 }).allowed, false)
})

test('queued rerun of another run counts its completed previous attempts', () => {
  const runs = [
    commandRun(1, { status: 'completed', run_attempt: 1 }),
    commandRun(2, { status: 'completed', run_attempt: 1 }),
    commandRun(3, { status: 'queued', conclusion: null, run_attempt: 2 }),
    commandRun(4, { status: 'in_progress', conclusion: null, run_attempt: 1 }),
  ]
  const result = evaluate(runs, {
    currentRunId: 4,
    currentRunAttempt: 1,
  })
  assert.equal(result.priorAttempts, 3)
  assert.equal(result.usedBefore, 3)
  assert.equal(result.totalWithCurrent, 4)
  assert.equal(result.allowed, false)
})

test('unfinished rerun with run_attempt > 1 counts its previous attempts', () => {
  const currentRunInProgress = commandRun(10, {
    status: 'in_progress',
    conclusion: null,
    run_attempt: 2,
  })
  const rerun = evaluate([currentRunInProgress], {
    currentRunId: 10,
    currentRunAttempt: 2,
  })
  assert.equal(rerun.priorAttempts, 0)
  assert.equal(rerun.usedBefore, 1)
  assert.equal(rerun.totalWithCurrent, 2)
  assert.equal(rerun.allowed, true)

  const historyFromEntry = evaluate([currentRunInProgress], {
    currentRunId: 10,
    currentRunAttempt: 1,
  })
  assert.equal(historyFromEntry.totalWithCurrent, 2)
  assert.equal(historyFromEntry.allowed, true)

  const oneOtherAllowed = evaluate([currentRunInProgress, commandRun(1)], {
    currentRunId: 10,
    currentRunAttempt: 2,
  })
  assert.equal(oneOtherAllowed.totalWithCurrent, 3)
  assert.equal(oneOtherAllowed.allowed, true)

  const oneOtherBlocked = evaluate([currentRunInProgress, commandRun(1), commandRun(2)], {
    currentRunId: 10,
    currentRunAttempt: 2,
  })
  assert.equal(oneOtherBlocked.totalWithCurrent, 4)
  assert.equal(oneOtherBlocked.allowed, false)
  assert.equal(oneOtherBlocked.usedBefore, 3)

  const tooManyAttempts = evaluate([], { currentRunId: 10, currentRunAttempt: 4 })
  assert.equal(tooManyAttempts.allowed, false)
  assert.equal(tooManyAttempts.usedBefore, 3)
})

test('unexpected API response structures fail closed', () => {
  assert.throws(() => collectWorkflowRuns(undefined), /Unexpected workflow runs API response/)
  assert.throws(() => collectWorkflowRuns([]), /Unexpected workflow runs API response/)
  assert.throws(() => collectWorkflowRuns({}), /Unexpected workflow runs API response/)
  assert.throws(
    () => collectWorkflowRuns({ workflow_runs: [] }),
    /Unexpected workflow runs API response/,
  )
  assert.throws(() => collectWorkflowRuns([{ not: [] }]), /Unexpected workflow runs API response/)
  assert.throws(
    () => collectWorkflowRuns([{ workflow_runs: [null] }]),
    /Unexpected workflow runs API response/,
  )
  assert.throws(
    () => collectWorkflowRuns([{ workflow_runs: [{ id: 1 }] }]),
    /Unexpected workflow runs API response/,
  )
  assert.deepEqual(collectWorkflowRuns([{ workflow_runs: [] }]), [])

  assert.throws(() => evaluate(undefined), /Unexpected workflow runs API response/)
  assert.throws(
    () =>
      evaluateBudget({
        runs: [],
        prNumber: PR,
        limit: 3,
        currentRunId: 1,
        currentRunAttempt: 1,
      }),
    /Unexpected workflow runs API response/,
  )
  assert.equal(evaluate([]).allowed, true)
})
