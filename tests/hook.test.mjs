import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commitFiles, createFeatureRepository, runGit, temporaryDirectory, writeFiles } from './support/repository.mjs';

process.env.CLAUDE_CONFIG_DIR = temporaryDirectory('code-review-user');

const { handleHook } = await import('../src/hook.mjs');
const { reviewStateDirectory, sessionRepositories, writeReview } = await import('../src/state.mjs');

const NOW = Date.UTC(2026, 0, 1);
const FILES = { 'src/a.ts': 'export const a = 1;\n' };

function bash(command, cwd, sessionId = 'session') {
  return { session_id: sessionId, cwd, tool_input: { command } };
}

function decisionOf(output) {
  return output?.hookSpecificOutput?.permissionDecision ?? null;
}

function reasonOf(output) {
  return output?.hookSpecificOutput?.permissionDecisionReason ?? '';
}

function record(repository, head, verdict) {
  writeReview(reviewStateDirectory(repository), head, { head, verdict });
}

function configure(repository, settings) {
  writeFiles(repository, { '.code-review/config.json': JSON.stringify(settings) });
}

test('pushing a feature branch whose head has no review is refused', () => {
  const { repository, head } = createFeatureRepository(FILES);

  const output = handleHook('gate', bash('git push -u origin feature', repository), NOW);

  assert.equal(decisionOf(output), 'deny');
  assert.match(reasonOf(output), new RegExp(`No code review is recorded for feature at ${head.slice(0, 7)}`));
  assert.match(reasonOf(output), /code-reviewer:review/);
});

test('pushing is allowed once the head has a review that is not a NO-GO', () => {
  const { repository, head } = createFeatureRepository(FILES);

  record(repository, head, 'GO-with-changes');

  assert.equal(handleHook('gate', bash('git push', repository), NOW), null);
});

test('a NO-GO review keeps the branch from being pushed or proposed', () => {
  const { repository, head } = createFeatureRepository(FILES);
  record(repository, head, 'NO-GO');

  assert.match(reasonOf(handleHook('gate', bash('git push', repository), NOW)), /is NO-GO/);
  assert.equal(decisionOf(handleHook('gate', bash('gh pr create --draft --fill', repository), NOW)), 'deny');
});

test('a commit made after the review needs a new review', () => {
  const { repository, head } = createFeatureRepository(FILES);
  record(repository, head, 'GO');
  commitFiles(repository, { 'src/b.ts': 'export const b = 2;\n' }, 'feat: more');

  assert.equal(decisionOf(handleHook('gate', bash('git push', repository), NOW)), 'deny');
});

test('the default branch, tags and deletions are never gated', () => {
  const { repository } = createFeatureRepository(FILES);

  assert.equal(handleHook('gate', bash('git push origin main', repository), NOW), null);
  assert.equal(handleHook('gate', bash('git push --tags', repository), NOW), null);
  assert.equal(handleHook('gate', bash('git push origin --delete feature', repository), NOW), null);
  assert.equal(handleHook('gate', bash('git status && git log', repository), NOW), null);
});

test('the gate reads the branch named in the command, not the one checked out', () => {
  const { repository } = createFeatureRepository(FILES);
  runGit(repository, 'checkout', '--quiet', 'main');

  assert.equal(handleHook('gate', bash('git push', repository), NOW), null);
  assert.equal(decisionOf(handleHook('gate', bash('git push origin feature:feature', repository), NOW)), 'deny');
  assert.equal(decisionOf(handleHook('gate', bash('gh pr create --head feature', repository), NOW)), 'deny');
});

test('the gate follows the directory the command runs in', () => {
  const { repository } = createFeatureRepository(FILES);
  const elsewhere = temporaryDirectory('code-review-elsewhere');

  assert.equal(handleHook('gate', bash('git push', elsewhere), NOW), null);
  assert.equal(decisionOf(handleHook('gate', bash(`git -C ${repository} push`, elsewhere), NOW)), 'deny');
  assert.equal(decisionOf(handleHook('gate', bash(`cd ${repository} && git push`, elsewhere), NOW)), 'deny');
});

test('a commit and a push chained in one command are refused, since the new commit has no review yet', () => {
  const { repository, head } = createFeatureRepository(FILES);
  record(repository, head, 'GO');

  const output = handleHook('gate', bash('git commit -am "fix" && git push', repository), NOW);

  assert.equal(decisionOf(output), 'deny');
  assert.match(reasonOf(output), /Commit and publish in separate commands/);
});

test('the settings turn the gate into a question, or off, or disable the plugin for a repository', () => {
  const { repository } = createFeatureRepository(FILES);

  configure(repository, { gate: 'ask' });
  assert.equal(decisionOf(handleHook('gate', bash('git push', repository), NOW)), 'ask');
  configure(repository, { gate: 'off' });
  assert.equal(handleHook('gate', bash('git push', repository), NOW), null);
  configure(repository, { enabled: false });
  assert.equal(handleHook('gate', bash('git push', repository), NOW), null);
});

test('a commit is remembered for its session, whatever directory the session works in', () => {
  const { repository } = createFeatureRepository(FILES);
  const elsewhere = temporaryDirectory('code-review-elsewhere');

  handleHook('track', bash(`git -C ${repository} commit -m "feat: x"`, elsewhere, 'tracked'), NOW);
  handleHook('track', bash('git status', repository, 'idle'), NOW);

  assert.deepEqual(sessionRepositories('tracked'), [repository]);
  assert.deepEqual(sessionRepositories('idle'), []);
});

test('the end of a turn asks once for the review of committed, unreviewed work', () => {
  const { repository, head } = createFeatureRepository(FILES);
  handleHook('track', bash('git commit -m "feat: x"', repository, 'ending'), NOW);

  const first = handleHook('remind', { session_id: 'ending', cwd: repository }, NOW);
  const second = handleHook('remind', { session_id: 'ending', cwd: repository }, NOW);

  assert.equal(first.hookSpecificOutput.hookEventName, 'Stop');
  assert.match(
    first.hookSpecificOutput.additionalContext,
    new RegExp(`feature \\(${head.slice(0, 7)}\\) in ${repository}`),
  );
  assert.match(first.hookSpecificOutput.additionalContext, /run the "code-reviewer:review" workflow/);
  assert.equal(second, null);
});

test('the reminder comes back for a new commit, and stops once the head is reviewed', () => {
  const { repository } = createFeatureRepository(FILES);
  handleHook('track', bash('git commit -m "feat: x"', repository, 'iterating'), NOW);
  handleHook('remind', { session_id: 'iterating' }, NOW);

  const head = commitFiles(repository, { 'src/b.ts': 'export const b = 2;\n' }, 'feat: more');
  const afterCommit = handleHook('remind', { session_id: 'iterating' }, NOW);
  const nextHead = commitFiles(repository, { 'src/c.ts': 'export const c = 3;\n' }, 'feat: again');
  record(repository, nextHead, 'GO');
  const afterReview = handleHook('remind', { session_id: 'iterating' }, NOW);

  assert.match(afterCommit.hookSpecificOutput.additionalContext, new RegExp(head.slice(0, 7)));
  assert.equal(afterReview, null);
});

test('no reminder is given while files are uncommitted, while a review runs, or for another session', () => {
  const { repository } = createFeatureRepository(FILES);
  handleHook('track', bash('git commit -m "feat: x"', repository, 'busy'), NOW);
  const running = [{ id: '1', type: 'workflow', name: 'code-reviewer:review' }];

  writeFiles(repository, { 'src/a.ts': 'export const a = 2;\n' });
  const whileDirty = handleHook('remind', { session_id: 'busy' }, NOW);
  runGit(repository, 'checkout', '--', 'src/a.ts');
  const whileReviewing = handleHook('remind', { session_id: 'busy', background_tasks: running }, NOW);
  const otherSession = handleHook('remind', { session_id: 'stranger' }, NOW);
  const alreadyContinuing = handleHook('remind', { session_id: 'busy', stop_hook_active: true }, NOW);

  assert.deepEqual([whileDirty, whileReviewing, otherSession, alreadyContinuing], [null, null, null, null]);
});

test('with the reminder set to ask, the user is asked before the review starts', () => {
  const { repository } = createFeatureRepository(FILES);
  commitFiles(repository, { '.code-review/config.json': JSON.stringify({ auto: 'ask' }) }, 'chore: settings');
  handleHook('track', bash('git commit -m "feat: x"', repository, 'asking'), NOW);

  const output = handleHook('remind', { session_id: 'asking' }, NOW);

  assert.match(output.hookSpecificOutput.additionalContext, /ask the user whether to review it now/);
});

test('with the reminder off, the end of a turn says nothing', () => {
  const { repository } = createFeatureRepository(FILES);
  commitFiles(repository, { '.code-review/config.json': JSON.stringify({ auto: 'off' }) }, 'chore: settings');
  handleHook('track', bash('git commit -m "feat: x"', repository, 'silent'), NOW);

  assert.equal(handleHook('remind', { session_id: 'silent' }, NOW), null);
});

test('an unknown hook mode is an error', () => {
  assert.throws(() => handleHook('launch', {}, NOW), /Unknown hook mode "launch"/);
});
