import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createFeatureRepository, temporaryDirectory } from './support/repository.mjs';

const EXECUTABLE = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'code-review');
const ENVIRONMENT = { ...process.env, CLAUDE_CONFIG_DIR: temporaryDirectory('code-review-user') };
const FILES = { 'src/a.ts': 'export const a = 1;\n' };

function run(args, input = '') {
  const result = spawnSync(process.execPath, [EXECUTABLE, ...args], { encoding: 'utf8', env: ENVIRONMENT, input });
  return { code: result.status, output: result.stdout, error: result.stderr };
}

test('scope prints a summary a workflow can read', () => {
  const { repository, head } = createFeatureRepository(FILES);

  const { code, output } = run(['scope', '--repo', repository]);

  assert.equal(code, 0);
  assert.equal(JSON.parse(output).head, head);
});

test('scope exits with a failure and still prints JSON when there is no repository', () => {
  const { code, output } = run(['scope', '--repo', temporaryDirectory('code-review-plain')]);

  assert.equal(code, 1);
  assert.equal(JSON.parse(output).ok, false);
});

test('a recorded verdict opens the publish gate for that commit', () => {
  const { repository, head } = createFeatureRepository(FILES);
  const push = JSON.stringify({ session_id: 's', cwd: repository, tool_input: { command: 'git push' } });

  const before = run(['hook', 'gate'], push);
  const record = run(['record', '--repo', repository, '--head', head, '--verdict', 'GO', '--warning', '0']);
  const after = run(['hook', 'gate'], push);
  const status = JSON.parse(run(['status', '--repo', repository]).output);

  assert.equal(JSON.parse(before.output).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(JSON.parse(record.output).recorded, true);
  assert.equal(after.output, '');
  assert.equal(after.code, 0);
  assert.equal(status.review.verdict, 'GO');
  assert.equal(status.review.head, head);
});

test('record refuses an unknown verdict and a commit that does not exist', () => {
  const { repository, head } = createFeatureRepository(FILES);

  const badVerdict = run(['record', '--repo', repository, '--head', head, '--verdict', 'OK']);
  const badHead = run(['record', '--repo', repository, '--head', 'f'.repeat(40), '--verdict', 'GO']);

  assert.equal(badVerdict.code, 2);
  assert.match(badVerdict.error, /--verdict must be one of GO, GO-with-changes, NO-GO/);
  assert.equal(badHead.code, 2);
  assert.match(badHead.error, /is not a commit of/);
});

test('rules lists the rules in force with their severity and source', () => {
  const { repository } = createFeatureRepository({
    ...FILES,
    '.code-review/rules/api/no-raw-sql.md': '---\ntitle: No raw SQL\nseverity: warning\n---\n',
    '.code-review/config.json': JSON.stringify({ rules: { disable: ['core/naming'] } }),
  });

  const { code, output } = run(['rules', '--repo', repository]);

  assert.equal(code, 0);
  assert.match(output, /warning\s+repository\s+api\/no-raw-sql {2}\(every file\)/);
  assert.match(output, /Disabled: core\/naming/);
});

test('a hook event with settings that cannot be read fails without blocking, with the reason', () => {
  const { repository } = createFeatureRepository({ ...FILES, '.code-review/config.json': '{ broken' });
  const push = JSON.stringify({ session_id: 's', cwd: repository, tool_input: { command: 'git push' } });

  const { code, error } = run(['hook', 'gate'], push);

  assert.equal(code, 1);
  assert.match(error, /Invalid review settings in/);
});

test('an unknown command prints the usage and fails', () => {
  const { code, output } = run(['frobnicate']);

  assert.equal(code, 2);
  assert.match(output, /Usage: code-review <command>/);
});
