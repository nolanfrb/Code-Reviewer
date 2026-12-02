export const meta = {
  name: 'review',
  description:
    'Review a finished feature branch: repository conventions first, one reviewer per area, every finding challenged, verdict recorded for the publish gate',
  whenToUse:
    'A feature is finished and must be reviewed before it is announced, pushed or proposed. Args, all optional: { repo: path of the checkout or worktree, base: ref to compare with, depth: "auto" | "quick" | "standard" | "deep", working: true to include uncommitted changes, spec: path of a specification, cli: command that runs the code-review executable }',
  phases: [
    { title: 'Scope', detail: 'diff, areas, rules in force, convention sources' },
    { title: 'Context', detail: 'repository conventions, impact graph, documented practices, gates' },
    { title: 'Review', detail: 'one reviewer per area, line by line' },
    { title: 'Verify', detail: 'skeptics try to refute each finding' },
    { title: 'Record', detail: 'verdict stored for the publish gate' },
  ],
};

const SEVERITY_RANK = { Critical: 0, Warning: 1, Info: 2 };
const SEVERITIES = Object.keys(SEVERITY_RANK);
const DEPTHS = ['auto', 'quick', 'standard', 'deep'];
const BASIS_KINDS = ['defect', 'repo-convention', 'rule', 'practice', 'taste'];
const VERIFY_LENSES = {
  reachability:
    'reachability. Can the real code paths produce this state? Look for the guard the reviewer may have missed: a validator, a middleware, a database constraint, a default set upstream, a caller that never passes that value.',
  weight:
    'weight. Is the severity right and is the basis real? Open the cited convention, rule or practice again and check that it says what the finding claims, that no higher-ranked repository convention allows this code, and that the diff touches or worsens the cited code.',
};
const LENS_REVIEWS = {
  security:
    'security. Authorization on every read and write, injection, secrets, validation of every input that crosses a trust boundary, data exposed in responses and logs.',
  tests:
    'tests. Would each test fail if the behavior broke? Missing tests for added behavior, assertions that lock in the observed output, test doubles tamer than the real dependency, state shared between tests.',
};
const REQUIRED_SCOPE_FIELDS = ['repo', 'branch', 'head', 'base', 'diffCommand', 'depth', 'units', 'scopeFile', 'methodFile'];

const text = { type: 'string' };
const textList = { type: 'array', items: text };
const objectOf = (properties) => ({ type: 'object', required: Object.keys(properties), properties });

const SCOPE_SCHEMA = {
  type: 'object',
  required: ['ok'],
  properties: {
    ok: { type: 'boolean' },
    error: text,
    empty: { type: 'boolean' },
    repo: text,
    branch: text,
    head: text,
    base: text,
    mergeBase: text,
    mode: text,
    dirty: { type: 'boolean' },
    recordable: { type: 'boolean' },
    diffCommand: text,
    depth: text,
    stats: { type: 'object' },
    units: {
      type: 'array',
      items: objectOf({ key: text, files: { type: 'integer' }, lines: { type: 'integer' } }),
    },
    ruleCount: { type: 'integer' },
    skipped: { type: 'integer' },
    research: { type: 'boolean' },
    model: { type: ['string', 'null'] },
    gates: textList,
    reportLanguage: text,
    problems: textList,
    scopeFile: text,
    methodFile: text,
  },
};
const CONVENTIONS_SCHEMA = objectOf({
  conventions: {
    type: 'array',
    items: objectOf({ statement: text, source: text, tier: { type: 'string', enum: ['tooling', 'written'] } }),
  },
  enforcedByTooling: textList,
  muted: { type: 'array', items: objectOf({ ruleId: text, reason: text, source: text }) },
  unread: textList,
});
const MAP_SCHEMA = objectOf({
  intent: text,
  graph: textList,
  forgottenCallers: textList,
  twins: textList,
  gaps: textList,
});
const RESEARCH_SCHEMA = objectOf({
  subjects: { type: 'array', items: objectOf({ name: text, version: text }) },
  practices: {
    type: 'array',
    items: objectOf({ statement: text, url: text, quote: text, verified: { type: 'boolean' } }),
  },
  uncovered: textList,
});
const GATES_SCHEMA = objectOf({
  gates: { type: 'array', items: objectOf({ command: text, exitCode: { type: 'integer' }, tail: text }) },
});
const FINDINGS_SCHEMA = objectOf({
  findings: {
    type: 'array',
    items: objectOf({
      severity: { type: 'string', enum: SEVERITIES },
      title: text,
      where: text,
      defect: text,
      breakage: text,
      fix: text,
      basis: objectOf({ kind: { type: 'string', enum: BASIS_KINDS }, ref: text }),
    }),
  },
  notVerified: textList,
  wellDone: textList,
});
const VERDICT_SCHEMA = objectOf({
  refuted: { type: 'boolean' },
  reason: text,
  severity: { type: 'string', enum: SEVERITIES },
});
const RECEIPT_SCHEMA = {
  type: 'object',
  required: ['recorded'],
  properties: { recorded: { type: 'boolean' }, error: text },
};

const input = typeof args === 'object' && args !== null ? args : {};
const hint = typeof args === 'string' ? args : '';
const cli = input.cli ?? 'code-review';
const requestedDepth = input.depth ?? DEPTHS.find((name) => hint.includes(name));
const working = input.working === true || hint.includes('working');
const quote = (value) => `'${String(value).replaceAll("'", `'\\''`)}'`;

const scopeCommand = [
  cli,
  'scope',
  `--repo ${quote(input.repo ?? '.')}`,
  input.base ? `--base ${quote(input.base)}` : '',
  requestedDepth ? `--depth ${quote(requestedDepth)}` : '',
  working ? '--working' : '',
]
  .filter(Boolean)
  .join(' ');

phase('Scope');
const scope = await agent(
  `Run this command exactly once and return the JSON object it prints, field for field, changing nothing:

${scopeCommand}

If the command cannot be run or prints no JSON, return {"ok": false, "error": "<its exact error output>"}. Do not review anything and do not run any other command.`,
  { schema: SCOPE_SCHEMA, effort: 'low', label: 'scope', phase: 'Scope' },
);

const missingScopeFields = scope?.ok ? REQUIRED_SCOPE_FIELDS.filter((field) => scope[field] === undefined) : [];
if (!scope?.ok || missingScopeFields.length > 0) {
  const error = scope?.ok
    ? `the scope summary lacks: ${missingScopeFields.join(', ')}`
    : (scope?.error ?? 'the scope agent returned nothing');
  log(`Review not started: ${error}`);
  return {
    ok: false,
    error,
    hint: 'When "code-review" is not found, the code-reviewer plugin is not enabled in this session: pass args.cli with the full path of its bin/code-review file.',
  };
}
if (scope.empty || scope.units.length === 0) {
  log(`Nothing to review between ${scope.base} and ${scope.branch}.`);
  return { ok: true, verdict: null, recorded: false, report: `Nothing to review between ${scope.base} and ${scope.branch}.` };
}
log(
  `${scope.branch} at ${scope.head.slice(0, 7)} against ${scope.base}, depth ${scope.depth}: ${scope.units
    .map((unit) => `${unit.key} (${unit.files} files, ${unit.lines} lines)`)
    .join(', ')}`,
);

const reviewModel = scope.model ? { model: scope.model } : {};
const notVerified = [];
const preamble = `You take part in a code review of branch ${scope.branch} (HEAD ${scope.head}) of the git repository at ${scope.repo}, compared with ${scope.base}.
Read ${scope.methodFile} first: it is your contract. The scope file ${scope.scopeFile} (JSON) lists the changed files of each area, the rules in force with the file that defines each one, and where the repository states its conventions.
The diff is: ${scope.diffCommand}
You are read-only: never edit, create, delete, commit, push or install anything.
Write the text fields of your answer in the language whose code is "${scope.reportLanguage ?? 'en'}"; keep identifiers, paths and code as they are.`;

const contextTasks = {
  conventions: () =>
    agent(
      `${preamble}

Your step: Conventions. Read the sources listed under "conventions" in the scope file and keep only what applies to the changed files. Return:
- conventions: each rule the repository states or enforces that a reviewer of this diff must respect, as one sentence, with the file (and line) that states it and its tier: "tooling" when a linter, formatter, compiler, hook or pipeline enforces it, "written" when a document states it. At most 40, the ones this diff can violate first;
- enforcedByTooling: what the tooling already checks mechanically, so that reviewers do not report it again;
- muted: every rule of the scope file, by id, that contradicts a repository convention or repeats a tooling check, with the reason and the source that outranks it;
- unread: the sources you did not read, and why.
Quote the sources, do not interpret them. Do not review the code.`,
      { schema: CONVENTIONS_SCHEMA, label: 'conventions', phase: 'Context', ...reviewModel },
    ),
};
if (scope.depth !== 'quick') {
  contextTasks.map = () =>
    agent(
      `${preamble}

Your step: Map. Without judging the code, trace the impact graph of every symbol the diff adds, changes or removes, by searching the whole repository, then reconstruct the intent of the change from the code and the commit messages alone. Return:
- intent: at most three sentences, and where the code and the commit messages disagree;
- graph: short lines of the form "symbol ← consumer (path:line)";
- forgottenCallers: consumers of a changed symbol that the diff should have updated and did not;
- twins: helpers, routes, types or shapes the diff adds while an equivalent already exists, with its location;
A list with nothing to report is empty: never add an entry to say that nothing was found.
- gaps: ${input.spec ? `where the code does less, or more, than the specification at ${input.spec} asks` : 'an empty list, since no specification was given'}.`,
      { schema: MAP_SCHEMA, label: 'map', phase: 'Context', ...reviewModel },
    );
}
if (scope.depth !== 'quick' && scope.research) {
  contextTasks.research = () =>
    agent(
      `${preamble}

Your step: Research. From the diff and the manifests listed in the scope file, name at most three technical subjects this change relies on and the exact versions the repository uses. For each, read the official documentation of that version (web search and fetch, or a documentation tool of this session) and keep the practices that apply to THIS diff. Return:
- subjects: each subject with its version;
- practices: at most eight, the ones this diff can break first, one sentence each, with the URL you read, a short quote and the qualifiers of the source, and verified=true only when you fetched that page during this run;
- uncovered: the subjects you could not document, and why.
A practice you recall but did not read is returned with verified=false. Do not review the code.`,
      { schema: RESEARCH_SCHEMA, label: 'research', phase: 'Context', ...reviewModel },
    );
}
if ((scope.gates ?? []).length > 0) {
  contextTasks.gates = () =>
    agent(
      `Run each of these commands from the directory ${scope.repo}, one at a time and exactly as written, and report for each one its exit code and the last 30 lines of its output:

${scope.gates.map((command) => `- ${command}`).join('\n')}

Read the exit code of the command itself, never the one of a pipe. Fix nothing, and run no other command that writes.`,
      { schema: GATES_SCHEMA, effort: 'low', label: 'gates', phase: 'Context' },
    );
}

phase('Context');
const contextKeys = Object.keys(contextTasks);
const contextResults = await parallel(contextKeys.map((key) => contextTasks[key]));
const context = Object.fromEntries(contextKeys.map((key, index) => [key, contextResults[index]]));
for (const key of contextKeys) {
  if (!context[key]) notVerified.push(`The ${key} step returned nothing: the review ran without it.`);
}

const conventions = (context.conventions?.conventions ?? []).map((convention, index) => ({
  id: `C${index + 1}`,
  ...convention,
}));
const conventionsById = new Map(conventions.map((convention) => [convention.id, convention]));
const muted = context.conventions?.muted ?? [];
const mutedRuleIds = new Set(muted.map((entry) => entry.ruleId));
const practices = (context.research?.practices ?? []).map((practice, index) => ({ id: `P${index + 1}`, ...practice }));
const practicesById = new Map(practices.map((practice) => [practice.id, practice]));
const gates = context.gates?.gates ?? [];
const failedGates = gates.filter((gate) => gate.exitCode !== 0);

const briefing = `Repository conventions (they outrank every other rule; cite them by id):
${JSON.stringify(conventions)}
Already enforced by tooling (do not report it again):
${JSON.stringify(context.conventions?.enforcedByTooling ?? [])}
Muted rules (do not apply them): ${JSON.stringify([...mutedRuleIds])}
Impact graph and intent:
${context.map ? JSON.stringify(context.map) : 'Not traced: trace the callers of every changed symbol yourself, as the Map step of the method describes, before judging.'}
Documented practices (lowest weight; cite them by id):
${JSON.stringify(practices)}`;

const reviewers = [
  ...scope.units.map((unit) => ({
    key: unit.key,
    task: `Your step: Review, for the area "${unit.key}". Review only the files listed for that area in the scope file, with the rules listed for it. Read the file of each rule before applying it.`,
  })),
  ...(scope.depth === 'deep'
    ? Object.entries(LENS_REVIEWS).map(([lens, subject]) => ({
        key: `lens:${lens}`,
        task: `Your step: Review, through one lens across every area of the scope file: ${subject}`,
      }))
    : []),
];

phase('Review');
const reports = await parallel(
  reviewers.map(
    (reviewer) => () =>
      agent(
        `${preamble}

${reviewer.task}
Read every changed line, the code around each hunk, and every caller of a changed symbol before judging. Return only findings you verified in the code, each with path:line, a concrete breakage scenario and its basis. List what you could not verify, and say in one or two lines what the change does well.

${briefing}`,
        { schema: FINDINGS_SCHEMA, label: `review:${reviewer.key}`, phase: 'Review', ...reviewModel },
      ),
  ),
);

const missingReviewers = reviewers.filter((_, index) => !reports[index]).map((reviewer) => reviewer.key);
const complete = missingReviewers.length === 0;
for (const key of missingReviewers) notVerified.push(`No review came back for "${key}".`);

const weigh = (finding) => {
  const { kind, ref } = finding.basis;
  if (kind === 'rule' && mutedRuleIds.has(ref)) return null;
  if (kind === 'taste') {
    return { ...finding, severity: 'Info', title: finding.title.startsWith('Nit:') ? finding.title : `Nit: ${finding.title}` };
  }
  if (kind === 'practice' && practicesById.get(ref)?.verified !== true) return { ...finding, severity: 'Info' };
  if (kind === 'repo-convention' && conventionsById.has(ref) && finding.severity === 'Info') {
    return { ...finding, severity: 'Warning' };
  }
  return finding;
};
const locationOf = (finding) => finding.where.replace(/[`\s]/g, '').toLowerCase();
const withoutDuplicates = (findings) => {
  const kept = [];
  for (const finding of findings) {
    const twin = kept.findIndex((other) => other.area !== finding.area && locationOf(other) === locationOf(finding));
    if (twin === -1) kept.push(finding);
    else if (SEVERITY_RANK[finding.severity] < SEVERITY_RANK[kept[twin].severity]) kept[twin] = finding;
  }
  return kept;
};

const reported = reports.flatMap((report, index) =>
  (report?.findings ?? []).map((finding) => ({ ...finding, area: reviewers[index].key })),
);
const weighed = reported.map(weigh).filter(Boolean);
const candidates = withoutDuplicates(weighed);
const mutedFindings = reported.length - weighed.length;
if (mutedFindings > 0) log(`${mutedFindings} finding(s) dropped: they rested on a muted rule.`);
if (weighed.length > candidates.length) log(`${weighed.length - candidates.length} duplicate finding(s) merged.`);
for (const [index, report] of reports.entries()) {
  for (const note of report?.notVerified ?? []) notVerified.push(`${reviewers[index].key}: ${note}`);
}

const lenses = scope.depth === 'deep' ? ['reachability', 'weight'] : ['reachability'];
const lowestSeverity = (severities) => severities.sort((left, right) => SEVERITY_RANK[right] - SEVERITY_RANK[left])[0];
const settle = (finding, votes) => {
  if (votes.length === 0) return { ...finding, unverified: true };
  const confirmations = votes.filter((vote) => !vote.refuted);
  const objections = votes.filter((vote) => vote.refuted).map((vote) => vote.reason);
  if (confirmations.length === 0) return { ...finding, dropped: true, objections };
  return {
    ...finding,
    severity: lowestSeverity([finding.severity, ...confirmations.map((vote) => vote.severity)]),
    objections,
  };
};

phase('Verify');
const challenged = candidates.filter((finding) => finding.severity !== 'Info');
const settled = await parallel(
  challenged.map(
    (finding, index) => () =>
      parallel(
        lenses.map(
          (lens) => () =>
            agent(
              `${preamble}

Your step: Verify. A reviewer reported the finding below. Try to REFUTE it through this lens: ${VERIFY_LENSES[lens]}
Open the cited code and follow every caller and writer of the state involved. Return refuted=true when the finding does not hold, cannot be reached through the real code paths, concerns code the diff neither touches nor worsens, or presents a preference as a defect. Default to refuted=true when you cannot confirm it. When it holds, return the severity the method's table gives it.

Finding:
${JSON.stringify(finding)}

Repository conventions:
${JSON.stringify(conventions)}`,
              { schema: VERDICT_SCHEMA, label: `verify:${index + 1}:${lens}`, phase: 'Verify', ...reviewModel },
            ),
        ),
      ).then((votes) => settle(finding, votes.filter(Boolean))),
  ),
);

const judged = settled.filter(Boolean);
const dropped = judged.filter((finding) => finding.dropped);
const confirmed = [
  ...judged.filter((finding) => !finding.dropped),
  ...candidates.filter((finding) => finding.severity === 'Info'),
].sort(
  (left, right) => SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity] || left.where.localeCompare(right.where),
);
for (const finding of confirmed.filter((entry) => entry.unverified)) {
  notVerified.push(`No skeptic answered for "${finding.title}" (${finding.where}): it is reported unchallenged.`);
}
if (challenged.length > judged.length) {
  notVerified.push(`${challenged.length - judged.length} finding(s) were lost during verification.`);
}
if (dropped.length > 0) log(`${dropped.length} finding(s) refuted and dropped.`);

const findingsOf = (severity) => confirmed.filter((finding) => finding.severity === severity);
const counts = Object.fromEntries(SEVERITIES.map((severity) => [severity, findingsOf(severity).length]));
const needsChanges = counts.Warning > 0 || failedGates.length > 0;
const verdict = counts.Critical > 0 ? 'NO-GO' : needsChanges ? 'GO-with-changes' : 'GO';

const basisOf = (finding) => {
  const { kind, ref } = finding.basis;
  if (kind === 'repo-convention') return `repository convention — ${conventionsById.get(ref)?.source ?? ref}`;
  if (kind === 'rule') return `rule \`${ref}\``;
  if (kind === 'practice') return `documented practice — ${practicesById.get(ref)?.url ?? ref}`;
  return kind === 'taste' ? 'preference' : 'defect';
};
const detailed = (finding) => [
  `### ${finding.title}`,
  '',
  `- **Where**: \`${finding.where}\``,
  `- **Defect**: ${finding.defect}`,
  `- **Breakage**: ${finding.breakage}`,
  `- **Fix**: ${finding.fix}`,
  `- **Basis**: ${basisOf(finding)}`,
  ...(finding.objections?.length ? [`- **Contested**: ${finding.objections.join(' / ')}`] : []),
  '',
];
const section = (title, lines) => (lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : []);
const bullets = (items) => items.map((item) => `- ${item}`);

const practiceIdsByUrl = new Map();
for (const practice of practices) {
  const label = practice.verified ? practice.id : `${practice.id}, not verified`;
  practiceIdsByUrl.set(practice.url, [...(practiceIdsByUrl.get(practice.url) ?? []), label]);
}
const sourceLines = [...practiceIdsByUrl.entries()].map(([url, ids]) => `${url} (${ids.join('; ')})`);

const report = [
  `# Code review — ${scope.branch} at ${scope.head.slice(0, 7)} against ${scope.base}`,
  '',
  '## Verdict',
  '',
  `**${verdict}** — ${counts.Critical} Critical, ${counts.Warning} Warning, ${counts.Info} Info${
    failedGates.length > 0 ? `, ${failedGates.length} gate(s) failing` : ''
  }${complete ? '' : ' — INCOMPLETE: at least one area was not reviewed'}`,
  '',
  ...section(`Critical (${counts.Critical})`, findingsOf('Critical').flatMap(detailed)),
  ...section(`Warning (${counts.Warning})`, findingsOf('Warning').flatMap(detailed)),
  ...section(
    `Info (${counts.Info})`,
    bullets(findingsOf('Info').map((finding) => `\`${finding.where}\` — ${finding.title}: ${finding.defect}`)),
  ),
  ...section(
    'Gates',
    bullets(gates.map((gate) => `\`${gate.command}\` → exit ${gate.exitCode}${gate.exitCode === 0 ? '' : `\n\n  ${gate.tail.split('\n').join('\n  ')}`}`)),
  ),
  ...section('Gaps with the specification', bullets(context.map?.gaps ?? [])),
  ...section(
    `Refuted and dropped (${dropped.length})`,
    bullets(dropped.map((finding) => `\`${finding.where}\` — ${finding.title}: ${finding.objections.join(' / ')}`)),
  ),
  ...section(
    'Not verified',
    bullets([
      ...notVerified,
      ...(context.conventions?.unread ?? []).map((entry) => `Convention source not read: ${entry}`),
      ...(context.research?.uncovered ?? []).map((entry) => `Not documented: ${entry}`),
      ...(scope.skipped > 0 ? [`${scope.skipped} generated or binary file(s) were not reviewed (listed in the scope file).`] : []),
      ...(scope.dirty ? ['The checkout has uncommitted changes that this review does not cover.'] : []),
      ...(gates.length === 0 ? ['No gate was run: none is configured.'] : []),
      ...(scope.problems ?? []).map((problem) => `Settings problem: ${problem}`),
    ]),
  ),
  ...section('Intent', context.map ? [context.map.intent] : []),
  ...section('Impact graph', context.map ? bullets([...context.map.graph]) : []),
  ...section('Forgotten callers and twins', bullets([...(context.map?.forgottenCallers ?? []), ...(context.map?.twins ?? [])])),
  ...section(
    'Weighting',
    bullets([
      `${conventions.length} repository convention(s) applied, ${scope.ruleCount ?? 0} rule(s) in force, ${practices.length} documented practice(s).`,
      ...muted.map((entry) => `Muted \`${entry.ruleId}\`: ${entry.reason} (${entry.source})`),
    ]),
  ),
  ...section('Sources consulted', bullets(sourceLines)),
  ...section('Well done', bullets(reports.flatMap((entry) => entry?.wellDone ?? []))),
  `Reviewed-Head: ${scope.head}`,
].join('\n');

phase('Record');
let recorded = false;
if (scope.recordable && complete) {
  const recordCommand = `${cli} record --repo ${quote(scope.repo)} --head ${scope.head} --verdict ${verdict} --critical ${counts.Critical} --warning ${counts.Warning} --info ${counts.Info}`;
  const receipt = await agent(
    `Run this command exactly once and report what it prints:

${recordCommand}

Return {"recorded": true} when it prints a JSON object whose "recorded" field is true. Otherwise return {"recorded": false, "error": "<its exact output>"}. Run no other command.`,
    { schema: RECEIPT_SCHEMA, effort: 'low', label: 'record', phase: 'Record' },
  );
  recorded = receipt?.recorded === true;
  if (!recorded) log(`The verdict was not recorded: ${receipt?.error ?? 'the record agent returned nothing'}`);
}

const recordLine = recorded
  ? `Recorded: ${verdict} for ${scope.head.slice(0, 7)}.`
  : `Not recorded: ${
      complete ? (scope.recordable ? 'the record step failed' : 'a review of uncommitted changes is never recorded') : 'the review is incomplete'
    }.`;

return {
  ok: true,
  verdict,
  complete,
  recorded,
  head: scope.head,
  branch: scope.branch,
  counts,
  report: `${report}\n${recordLine}`,
  next: 'Relay this report to the user in full, findings first. Fix nothing unless the user asks. A new commit needs a new review.',
};
