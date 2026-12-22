import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildAuditPlan,
  buildFindingIssuePayloads,
  buildLogPayload,
  createTrainingReport,
  findingKey,
  flattenPaginatedPages,
  parseAgentAnalysis,
  prepareAuditPublication,
  resultFingerprint,
} from './accessibility-audit.mjs'

const BOT = { login: 'github-actions[bot]' }
const MODE_NORMAL = 'normal'
const MODE_TRAINING = 'training'

function makeFinding(overrides = {}) {
  const screen = overrides.screen ?? 'owner'
  const ruleId = overrides.ruleId ?? 'color-contrast'
  return {
    key: findingKey(screen, ruleId),
    kind: 'real',
    ruleId,
    screen,
    url: '/owner',
    impact: 'serious',
    help: 'Elements must meet minimum color contrast ratio thresholds',
    description: 'Ensures the contrast between foreground and background colors meets WCAG 2 AA',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
    wcagTags: ['wcag2aa', 'wcag143'],
    nodes: [
      {
        target: ['#submit'],
        html: '<button id="submit">Отправить</button>',
        failureSummary: 'Fix any of the following: Element has insufficient color contrast',
      },
    ],
    ...overrides,
  }
}

function makeReport({ findings = [], mode = MODE_NORMAL, metadata = {} } = {}) {
  return {
    schemaVersion: 1,
    status: 'ok',
    mode,
    generatedAt: '2026-12-22T00:00:00.000Z',
    commitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    runUrl: 'https://github.com/example/repo/actions/runs/100',
    pages: [{ screen: 'owner', url: '/owner' }],
    findings,
    ...metadata,
  }
}

function metadata(overrides = {}) {
  return {
    runUrl: 'https://github.com/example/repo/actions/runs/100',
    commitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    artifactName: 'accessibility-audit-normal-100-1',
    runId: '100',
    runAttempt: '1',
    ...overrides,
  }
}

function makeAnalysis(plan) {
  const findings = plan.newFindings.map((finding) => ({
    key: finding.key,
    title: `Проблема ${finding.ruleId}`,
    problem: `Описание проблемы ${finding.screen}`,
    action: 'Исправить контраст и проверить повторно',
  }))
  return parseAgentAnalysis(
    JSON.stringify({
      findings,
      logSummary: plan.log.shouldLog ? 'Краткий итог аудита' : '',
    }),
    plan,
  )
}

function logIssueFromBody(body, number = 99) {
  return {
    number,
    user: BOT,
    body,
  }
}

test('finding key and result fingerprint are stable across metadata changes', () => {
  const finding = makeFinding()
  assert.equal(findingKey('owner', 'color-contrast'), finding.key)
  assert.match(finding.key, /^real-[0-9a-f]{16}$/)

  const first = makeReport({ findings: [finding] })
  const second = makeReport({
    findings: [finding],
    metadata: {
      generatedAt: '2027-01-01T10:00:00.000Z',
      commitSha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      runUrl: 'https://github.com/example/repo/actions/runs/999',
    },
  })
  assert.equal(resultFingerprint(first, MODE_NORMAL), resultFingerprint(second, MODE_NORMAL))

  const changedFinding = makeReport({
    findings: [
      makeFinding({
        nodes: [
          {
            target: ['#other'],
            html: '<button id="other">Другая</button>',
            failureSummary: 'Другая ошибка',
          },
          {
            target: ['#extra'],
            html: '<button id="extra">Ещё</button>',
            failureSummary: 'Ещё одна ошибка',
          },
        ],
      }),
    ],
  })
  assert.notEqual(
    resultFingerprint(first, MODE_NORMAL),
    resultFingerprint(changedFinding, MODE_NORMAL),
  )

  const changedSelectorOnly = makeReport({
    findings: [
      makeFinding({
        nodes: [
          {
            target: ['#other'],
            html: '<button id="other">Другая</button>',
            failureSummary: 'Другая ошибка',
          },
        ],
      }),
    ],
  })
  assert.equal(
    resultFingerprint(first, MODE_NORMAL),
    resultFingerprint(changedSelectorOnly, MODE_NORMAL),
  )
})

test('empty report is valid and distinct from an error report', () => {
  const empty = makeReport({ findings: [] })
  const plan = buildAuditPlan({
    report: empty,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  assert.equal(plan.reportStatus, 'ok')
  assert.equal(plan.newFindings.length, 0)
  assert.equal(plan.log.shouldLog, true)

  const analysis = parseAgentAnalysis(
    JSON.stringify({ findings: [], logSummary: 'Нарушений доступности не найдено.' }),
    plan,
  )
  assert.equal(analysis.findings.length, 0)
  const logPayload = buildLogPayload({
    report: empty,
    plan,
    analysis,
    metadata: metadata(),
    createdIssues: [],
  })
  assert.equal(logPayload.kind, 'create-log-issue')
  assert.match(logPayload.body, /Нарушений доступности не найдено/)
  assert.match(logPayload.body, /accessibility-audit-log-content:/)

  const failed = { ...makeReport(), status: 'error', error: 'Browser crashed' }
  assert.throws(
    () =>
      buildAuditPlan({
        report: failed,
        mode: MODE_NORMAL,
        issuesPages: [[]],
        commentsPages: [[]],
      }),
    /refusing to interpret it as no findings/,
  )
  assert.throws(() => resultFingerprint(failed, MODE_NORMAL), /refusing to interpret/)
})

test('pagination is flattened and markers from later pages are checked', () => {
  const finding = makeFinding()
  const report = makeReport({ findings: [finding] })
  const issuesPages = [
    [{ number: 1, user: BOT, body: '<!-- accessibility-audit-log -->\n# Журнал' }],
    [
      {
        number: 2,
        user: { login: 'someone-else' },
        body: `<!-- accessibility-audit-finding:${finding.key} -->`,
      },
      {
        number: 3,
        user: BOT,
        pull_request: { url: 'https://example.test/pulls/3' },
        body: `<!-- accessibility-audit-finding:${finding.key} -->`,
      },
      {
        number: 4,
        user: BOT,
        state: 'closed',
        body: `<!-- accessibility-audit-finding:${finding.key} -->`,
      },
    ],
  ]
  const commentsPages = [[], []]
  const plan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages,
    commentsPages,
  })
  assert.equal(plan.newFindings.length, 0)
  assert.equal(plan.log.issueNumber, 1)
  assert.equal(plan.log.shouldLog, true)

  assert.deepEqual(flattenPaginatedPages([[1, 2], [3]], 'issues'), [1, 2, 3])
  assert.throws(() => flattenPaginatedPages({}, 'issues'), /expected an array of pages/)
  assert.throws(() => flattenPaginatedPages([[], 'bad'], 'issues'), /page is not an array/)
})

test('published finding and log markers deduplicate a repeated run after metadata changes', () => {
  const finding = makeFinding()
  const report = makeReport({ findings: [finding] })
  const plan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  assert.equal(plan.newFindings.length, 1)
  assert.equal(plan.log.shouldLog, true)

  const analysis = makeAnalysis(plan)
  const [issuePayload] = buildFindingIssuePayloads({
    report,
    plan,
    analysis,
    metadata: metadata(),
  })
  assert.match(issuePayload.body, /<!-- accessibility-audit-finding:real-[0-9a-f]{16} -->/)
  assert.match(issuePayload.body, /This was generated by AI/)

  const logPayload = buildLogPayload({
    report,
    plan,
    analysis,
    metadata: metadata(),
    createdIssues: [{ number: 10, key: finding.key, url: 'https://example.test/issues/10' }],
  })
  assert.equal(logPayload.kind, 'create-log-issue')

  const repeatReport = makeReport({
    findings: [finding],
    metadata: {
      generatedAt: '2027-01-02T00:00:00.000Z',
      commitSha: 'cccccccccccccccccccccccccccccccccccccccc',
      runUrl: 'https://github.com/example/repo/actions/runs/200',
    },
  })
  const publishedLogIssue = { number: 11, user: BOT, body: logPayload.body }
  const repeatPlanWithLogIssue = buildAuditPlan({
    report: repeatReport,
    mode: MODE_NORMAL,
    issuesPages: [[{ number: 10, user: BOT, body: issuePayload.body }, publishedLogIssue]],
    commentsPages: [[], []],
  })
  assert.equal(repeatPlanWithLogIssue.newFindings.length, 0)
  assert.equal(repeatPlanWithLogIssue.log.issueNumber, 11)
  assert.equal(repeatPlanWithLogIssue.log.shouldLog, false)
  assert.equal(
    buildLogPayload({
      report: repeatReport,
      plan: repeatPlanWithLogIssue,
      analysis: { findings: [], logSummary: '' },
      metadata: metadata({ runUrl: repeatReport.runUrl }),
      createdIssues: [],
    }),
    null,
  )
})

test('log comparison uses the latest paginated comment and ignores metadata', () => {
  const finding = makeFinding()
  const report = makeReport({ findings: [finding] })
  const firstPlan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  const fingerprint = firstPlan.resultFingerprint
  const logIssue = logIssueFromBody(
    `<!-- accessibility-audit-log -->\n<!-- accessibility-audit-log-content:${fingerprint} -->`,
  )
  const commentsPages = [
    [
      {
        id: 1,
        user: BOT,
        issue_url: 'https://api.github.com/repos/example/repo/issues/99',
        created_at: '2026-12-20T00:00:00Z',
        body: '<!-- accessibility-audit-log-content:old -->',
      },
    ],
    [
      {
        id: 2,
        user: BOT,
        issue_url: 'https://api.github.com/repos/example/repo/issues/99',
        created_at: '2026-12-21T00:00:00Z',
        body: `<!-- accessibility-audit-log-content:${fingerprint} -->`,
      },
    ],
  ]
  const plan = buildAuditPlan({
    report: makeReport({
      findings: [finding],
      metadata: { commitSha: 'dddd', runUrl: 'https://example.test/run', generatedAt: 'later' },
    }),
    mode: MODE_NORMAL,
    issuesPages: [[logIssue]],
    commentsPages,
  })
  assert.equal(plan.log.shouldLog, false)
})

test('training and real findings stay separate and training issues are marked', () => {
  const realFinding = makeFinding()
  const realReport = makeReport({ findings: [realFinding] })
  const trainingReport = createTrainingReport(metadata())
  const realPlan = buildAuditPlan({
    report: realReport,
    mode: MODE_NORMAL,
    issuesPages: [
      [
        {
          number: 5,
          user: BOT,
          body: `<!-- accessibility-audit-finding:${trainingReport.findings[0].key} -->`,
        },
      ],
    ],
    commentsPages: [[]],
  })
  assert.equal(realPlan.training, false)
  assert.equal(realPlan.newFindings.length, 1)
  assert.equal(realPlan.newFindings[0].key, realFinding.key)

  const trainingPlan = buildAuditPlan({
    report: trainingReport,
    mode: MODE_TRAINING,
    issuesPages: [
      [
        {
          number: 6,
          user: BOT,
          body: `<!-- accessibility-audit-finding:${realFinding.key} -->`,
        },
      ],
    ],
    commentsPages: [[]],
  })
  assert.equal(trainingPlan.training, true)
  assert.equal(trainingPlan.newFindings.length, 1)
  assert.equal(trainingPlan.log.marker, '<!-- accessibility-audit-training-log -->')

  const analysis = makeAnalysis(trainingPlan)
  const [payload] = buildFindingIssuePayloads({
    report: trainingReport,
    plan: trainingPlan,
    analysis,
    metadata: metadata(),
  })
  assert.match(payload.title, /^\[УЧЕБНЫЙ\] /)
  assert.match(payload.body, /УЧЕБНЫЙ ОТЧЁТ/)
  assert.match(payload.body, /не является подтверждённым дефектом/)

  const mixedReport = makeReport({
    mode: MODE_TRAINING,
    findings: [realFinding],
  })
  assert.throws(
    () =>
      buildAuditPlan({
        report: mixedReport,
        mode: MODE_TRAINING,
        issuesPages: [[]],
        commentsPages: [[]],
      }),
    /Mixed audit findings/,
  )
})

test('duplicate created between analysis and publication is skipped', () => {
  const firstFinding = makeFinding({ screen: 'owner', ruleId: 'color-contrast' })
  const secondFinding = makeFinding({ screen: 'book-list', ruleId: 'label-content-name-mismatch' })
  const report = makeReport({ findings: [firstFinding, secondFinding] })
  const promptPlan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  assert.equal(promptPlan.newFindings.length, 2)
  const analysis = makeAnalysis(promptPlan)
  const rawAnalysis = JSON.stringify({
    findings: analysis.findings,
    logSummary: analysis.logSummary,
  })
  const freshIssuesPages = [
    [
      {
        number: 50,
        user: BOT,
        body: `<!-- accessibility-audit-finding:${firstFinding.key} -->`,
      },
    ],
  ]
  const prepared = prepareAuditPublication({
    report,
    mode: MODE_NORMAL,
    promptPlan,
    freshIssuesPages,
    freshCommentsPages: [[]],
    rawAnalysis,
    metadata: metadata(),
  })
  assert.deepEqual(
    prepared.plan.newFindings.map((finding) => finding.key),
    [secondFinding.key],
  )
  assert.deepEqual(
    prepared.findingPayloads.map((payload) => payload.key),
    [secondFinding.key],
  )
  assert.equal(
    prepared.findingPayloads.some((payload) => payload.body.includes(firstFinding.key)),
    false,
  )
  assert.equal(prepared.findingPayloads.length, 1)
})

test('agent output is validated and untrusted markers are escaped', () => {
  const finding = makeFinding()
  const report = makeReport({ findings: [finding] })
  const plan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  assert.throws(() => parseAgentAnalysis('not json', plan), /not valid JSON/)
  assert.throws(
    () => parseAgentAnalysis(JSON.stringify({ findings: [], logSummary: 'x' }), plan),
    /missing findings/,
  )
  assert.throws(
    () =>
      parseAgentAnalysis(
        JSON.stringify({
          findings: [
            {
              key: finding.key,
              title: 't',
              problem: 'p',
              action: 'a',
            },
            {
              key: 'real-unexpected',
              title: 't',
              problem: 'p',
              action: 'a',
            },
          ],
          logSummary: 'x',
        }),
        plan,
      ),
    /Unexpected finding key/,
  )
  assert.throws(
    () =>
      parseAgentAnalysis(
        JSON.stringify({
          findings: [{ key: finding.key, title: 't', problem: 'p', action: 'a' }],
          logSummary: '  ',
        }),
        plan,
      ),
    /no logSummary/,
  )

  const analysis = parseAgentAnalysis(
    JSON.stringify({
      findings: [
        {
          key: finding.key,
          title: 'Контраст\nкнопки',
          problem: 'Текст <!-- accessibility-audit-finding:fake -->',
          action: 'Исправить --> контраст',
        },
      ],
      logSummary: 'Найдена проблема <!-- accessibility-audit-log-content:fake -->',
    }),
    plan,
  )
  const [payload] = buildFindingIssuePayloads({
    report,
    plan,
    analysis,
    metadata: metadata(),
  })
  assert.equal(payload.title, 'Доступность: Контраст кнопки')
  assert.equal(payload.body.match(/<!-- accessibility-audit-finding:/g)?.length, 1)
  assert.match(payload.body, /&lt;!-- accessibility-audit-finding:fake --&gt;/)

  const logPayload = buildLogPayload({
    report,
    plan,
    analysis,
    metadata: metadata(),
    createdIssues: [],
  })
  assert.equal(logPayload.body.match(/<!-- accessibility-audit-log-content:/g)?.length, 1)
})

test('empty report without new findings does not create issues but records the result once', () => {
  const report = makeReport({ findings: [] })
  const plan = buildAuditPlan({
    report,
    mode: MODE_NORMAL,
    issuesPages: [[]],
    commentsPages: [[]],
  })
  const analysis = makeAnalysis(plan)
  assert.equal(
    buildFindingIssuePayloads({ report, plan, analysis, metadata: metadata() }).length,
    0,
  )
  const logPayload = buildLogPayload({
    report,
    plan,
    analysis,
    metadata: metadata(),
    createdIssues: [],
  })
  assert.match(logPayload.body, /Новых задач нет/)
  assert.match(logPayload.body, /Нарушений доступности не найдено/)
})
