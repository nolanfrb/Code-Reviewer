import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readWorkflowMeta, runWorkflow } from './support/workflow.mjs';

const WORKFLOW_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'workflows', 'review.js');
const HEAD = 'a'.repeat(40);

function scopeSummary(overrides = {}) {
  return {
    ok: true,
    empty: false,
    repo: '/tmp/sample',
    branch: 'feature',
    head: HEAD,
    base: 'origin/main',
    mode: 'branch',
    dirty: false,
    recordable: true,
    diffCommand: "git -C '/tmp/sample' diff base head",
    depth: 'standard',
    units: [{ key: 'src', files: 2, lines: 40 }],
    ruleCount: 3,
    skipped: 0,
    research: true,
    model: null,
    gates: [],
    reportLanguage: 'en',
    problems: [],
    scopeFile: '/tmp/sample/.git/code-review/scope/x.json',
    methodFile: '/plugin/review/method.md',
    ...overrides,
  };
}

function finding(overrides = {}) {
  return {
    severity: 'Warning',
    title: 'Counter read before the write',
    where: 'src/counter.ts:12',
    defect: 'The counter is read before it is updated.',
    breakage: 'Two requests in a row return the same value.',
    fix: 'Read after the update.',
    basis: { kind: 'defect', ref: '' },
    ...overrides,
  };
}

function responder(answers) {
  const defaults = {
    scope: scopeSummary(),
    conventions: { conventions: [], enforcedByTooling: [], muted: [], unread: [] },
    map: { intent: 'Adds a counter.', graph: [], forgottenCallers: [], twins: [], gaps: [] },
    research: { subjects: [], practices: [], uncovered: [] },
    review: { findings: [], notVerified: [], wellDone: [] },
    verify: { refuted: false, reason: 'holds', severity: 'Warning' },
    record: { recorded: true },
  };
  return (label, prompt, options) => {
    const answer = { ...defaults, ...answers }[label] ?? { ...defaults, ...answers }[label.split(':')[0]];
    return typeof answer === 'function' ? answer(label, prompt, options) : answer;
  };
}

function labelsOf(calls) {
  return calls.map((call) => call.label);
}

test('the phases listed in meta are the ones the script opens', async () => {
  const { phases } = await runWorkflow(WORKFLOW_FILE, { args: undefined, respond: responder({}) });

  assert.deepEqual(
    phases,
    readWorkflowMeta(WORKFLOW_FILE).phases.map((entry) => entry.title),
  );
});

test('a failing scope stops the review before any reviewer runs', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({ scope: { ok: false, error: 'code-review: command not found' } }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.error, 'code-review: command not found');
  assert.deepEqual(labelsOf(calls), ['scope']);
});

test('an empty diff is reported without a verdict and without a record', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({ scope: scopeSummary({ empty: true, units: [] }) }),
  });

  assert.equal(result.verdict, null);
  assert.equal(result.recorded, false);
  assert.deepEqual(labelsOf(calls), ['scope']);
});

test('the scope command carries the repository, the base, the depth and the executable given as arguments', async () => {
  const { calls } = await runWorkflow(WORKFLOW_FILE, {
    args: { repo: "/tmp/it's here", base: 'origin/dev', depth: 'deep', cli: '/plugin/bin/code-review' },
    respond: responder({ scope: { ok: false, error: 'stop' } }),
  });

  assert.match(
    calls[0].prompt,
    /\/plugin\/bin\/code-review scope --repo '\/tmp\/it'\\''s here' --base 'origin\/dev' --depth 'deep'/,
  );
});

test('a clean review is a GO and its verdict is recorded for the reviewed commit', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, { args: {}, respond: responder({}) });

  assert.equal(result.verdict, 'GO');
  assert.equal(result.recorded, true);
  assert.match(calls.at(-1).prompt, new RegExp(`record --repo '/tmp/sample' --head ${HEAD} --verdict GO `));
  assert.match(result.report, new RegExp(`Reviewed-Head: ${HEAD}`));
});

test('a confirmed Critical finding makes the review a NO-GO', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      review: { findings: [finding({ severity: 'Critical' })], notVerified: [], wellDone: [] },
      verify: { refuted: false, reason: 'reachable', severity: 'Critical' },
    }),
  });

  assert.equal(result.verdict, 'NO-GO');
  assert.deepEqual(result.counts, { Critical: 1, Warning: 0, Info: 0 });
  assert.match(result.report, /## Critical \(1\)/);
});

test('a finding every skeptic refutes is dropped and no longer weighs on the verdict', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      review: { findings: [finding({ severity: 'Critical' })], notVerified: [], wellDone: [] },
      verify: { refuted: true, reason: 'a validator rejects that input upstream', severity: 'Info' },
    }),
  });

  assert.equal(result.verdict, 'GO');
  assert.match(result.report, /## Refuted and dropped \(1\)/);
  assert.match(result.report, /a validator rejects that input upstream/);
});

test('a skeptic who confirms a finding at a lower severity lowers it', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      review: { findings: [finding({ severity: 'Critical' })], notVerified: [], wellDone: [] },
      verify: { refuted: false, reason: 'real but no data is lost', severity: 'Warning' },
    }),
  });

  assert.equal(result.verdict, 'GO-with-changes');
  assert.deepEqual(result.counts, { Critical: 0, Warning: 1, Info: 0 });
});

test('a preference is reported as an Info nit whatever severity the reviewer gave it', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      review: {
        findings: [finding({ severity: 'Warning', title: 'Prefer early return', basis: { kind: 'taste', ref: '' } })],
        notVerified: [],
        wellDone: [],
      },
    }),
  });

  assert.equal(result.verdict, 'GO');
  assert.match(result.report, /Nit: Prefer early return/);
  assert.equal(labelsOf(calls).filter((label) => label.startsWith('verify')).length, 0);
});

test('a finding resting on a practice that was not read in this run is an Info', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      research: {
        subjects: [],
        practices: [
          { statement: 'Use the batch API.', url: 'https://example.com/docs', quote: 'should', verified: false },
        ],
        uncovered: [],
      },
      review: { findings: [finding({ basis: { kind: 'practice', ref: 'P1' } })], notVerified: [], wellDone: [] },
    }),
  });

  assert.deepEqual(result.counts, { Critical: 0, Warning: 0, Info: 1 });
});

test('a violation of a repository convention is a Warning at least', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      conventions: {
        conventions: [{ statement: 'Queries live in repositories.', source: 'CONTRIBUTING.md:12', tier: 'written' }],
        enforcedByTooling: [],
        muted: [],
        unread: [],
      },
      review: {
        findings: [finding({ severity: 'Info', basis: { kind: 'repo-convention', ref: 'C1' } })],
        notVerified: [],
        wellDone: [],
      },
    }),
  });

  assert.equal(result.verdict, 'GO-with-changes');
  assert.match(result.report, /repository convention — CONTRIBUTING\.md:12/);
});

test('a finding resting on a rule the repository mutes is not reported', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      conventions: {
        conventions: [],
        enforcedByTooling: [],
        muted: [{ ruleId: 'core/naming', reason: 'the linter enforces naming', source: 'biome.json' }],
        unread: [],
      },
      review: { findings: [finding({ basis: { kind: 'rule', ref: 'core/naming' } })], notVerified: [], wellDone: [] },
    }),
  });

  assert.equal(result.verdict, 'GO');
  assert.match(result.report, /Muted `core\/naming`: the linter enforces naming \(biome\.json\)/);
});

test('a review with an area that returned nothing is incomplete and is not recorded', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      scope: scopeSummary({
        units: [
          { key: 'src', files: 1, lines: 10 },
          { key: 'docs', files: 1, lines: 5 },
        ],
      }),
      review: (label) => (label === 'review:docs' ? null : { findings: [], notVerified: [], wellDone: [] }),
    }),
  });

  assert.equal(result.complete, false);
  assert.equal(result.recorded, false);
  assert.ok(!labelsOf(calls).includes('record'));
  assert.match(result.report, /INCOMPLETE/);
});

test('a review of uncommitted changes is never recorded', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: { working: true },
    respond: responder({ scope: scopeSummary({ mode: 'working', recordable: false }) }),
  });

  assert.equal(result.recorded, false);
  assert.ok(!labelsOf(calls).includes('record'));
  assert.match(calls[0].prompt, /--working/);
});

test('a quick review skips the impact graph and the research', async () => {
  const { calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({ scope: scopeSummary({ depth: 'quick', units: [{ key: '(all)', files: 1, lines: 10 }] }) }),
  });

  assert.deepEqual(labelsOf(calls), ['scope', 'conventions', 'review:(all)', 'record']);
});

test('research is skipped when the settings turn it off', async () => {
  const { calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({ scope: scopeSummary({ research: false }) }),
  });

  assert.ok(!labelsOf(calls).includes('research'));
  assert.ok(labelsOf(calls).includes('map'));
});

test('a deep review adds the security and tests lenses and two skeptics per finding', async () => {
  const { result, calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      scope: scopeSummary({ depth: 'deep' }),
      review: { findings: [finding()], notVerified: [], wellDone: [] },
    }),
  });

  const labels = labelsOf(calls);
  assert.ok(labels.includes('review:lens:security'));
  assert.ok(labels.includes('review:lens:tests'));
  assert.deepEqual(result.counts, { Critical: 0, Warning: 1, Info: 0 });
  assert.deepEqual(
    labels.filter((label) => label.startsWith('verify')),
    ['verify:1:reachability', 'verify:1:weight'],
  );
});

test('findings are reported before the context that led to them, and each documentation page is listed once', async () => {
  const page = 'https://example.com/docs/queries';
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      research: {
        subjects: [],
        practices: [
          { statement: 'Bind values.', url: page, quote: 'should', verified: true },
          { statement: 'Bound the limit.', url: page, quote: 'by default', verified: false },
        ],
        uncovered: [],
      },
      review: { findings: [finding()], notVerified: [], wellDone: [] },
    }),
  });

  const positionOf = (heading) => result.report.indexOf(heading);
  assert.ok(positionOf('## Warning (1)') > positionOf('## Verdict'));
  assert.ok(positionOf('## Warning (1)') < positionOf('## Not verified'));
  assert.ok(positionOf('## Not verified') < positionOf('## Intent'));
  assert.ok(result.report.includes(`- ${page} (P1; P2, not verified)`));
  assert.equal(result.report.split(page).length - 1, 1);
});

test('a failing gate asks for changes even when no finding remains', async () => {
  const { result } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({
      scope: scopeSummary({ gates: ['npm test'] }),
      gates: { gates: [{ command: 'npm test', exitCode: 1, tail: '1 failing' }] },
    }),
  });

  assert.equal(result.verdict, 'GO-with-changes');
  assert.match(result.report, /`npm test` → exit 1/);
});

test('the reviewers run on the model the settings name', async () => {
  const { calls } = await runWorkflow(WORKFLOW_FILE, {
    args: {},
    respond: responder({ scope: scopeSummary({ model: 'sonnet' }) }),
  });

  assert.equal(calls.find((call) => call.label === 'review:src').options.model, 'sonnet');
  assert.equal(calls.find((call) => call.label === 'scope').options.model, undefined);
});
