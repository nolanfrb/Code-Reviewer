import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  commitFiles,
  createFeatureRepository,
  createRepository,
  runGit,
  temporaryDirectory,
  writeFiles,
} from './support/repository.mjs';

process.env.CLAUDE_CONFIG_DIR = temporaryDirectory('code-review-user');

const { buildScope } = await import('../src/scope.mjs');

const RULE = '---\ntitle: Sample\nseverity: warning\n---\n';
const SWIFT_RULE = '---\ntitle: Swift only\nseverity: critical\nlanguages: [swift]\n---\n';

function pluginWith(rules) {
  const pluginRoot = temporaryDirectory('code-review-plugin');
  writeFiles(pluginRoot, rules);
  return pluginRoot;
}

function scopeOf(repository, options = {}) {
  return buildScope({ directory: repository, pluginRoot: pluginWith({ 'rules/core/sample.md': RULE }), ...options });
}

function lines(count) {
  return Array.from({ length: count }, (_, index) => `export const value${index} = ${index};\n`).join('');
}

test('a directory outside a repository gives an error instead of a scope', () => {
  const { summary } = scopeOf(temporaryDirectory('code-review-plain'));

  assert.equal(summary.ok, false);
  assert.match(summary.error, /is not inside a git repository/);
});

test('a branch with no change against its base has nothing to review', () => {
  const { summary } = scopeOf(createRepository());

  assert.equal(summary.ok, true);
  assert.equal(summary.empty, true);
  assert.deepEqual(summary.units, []);
});

test('the scope names the branch, its head, its base and the command that shows the diff', () => {
  const { repository, head } = createFeatureRepository({ 'src/a.ts': lines(2) });

  const { summary } = scopeOf(repository);

  assert.equal(summary.branch, 'feature');
  assert.equal(summary.head, head);
  assert.equal(summary.base, 'main');
  assert.equal(summary.mode, 'branch');
  assert.equal(summary.recordable, true);
  assert.equal(summary.diffCommand, `git -C '${repository}' diff ${summary.mergeBase} ${head}`);
  assert.deepEqual(summary.stats, { files: 1, insertions: 2, deletions: 0 });
});

test('a small change is reviewed as one unit at quick depth', () => {
  const { repository } = createFeatureRepository({ 'src/a.ts': lines(3), 'docs/b.md': 'text\n' });

  const { summary } = scopeOf(repository);

  assert.equal(summary.depth, 'quick');
  assert.deepEqual(summary.units, [{ key: '(all)', files: 2, lines: 4 }]);
});

test('a larger change is split by area, workspace members apart, largest first', () => {
  const { repository } = createFeatureRepository({
    'apps/api/src/a.ts': lines(60),
    'apps/web/src/b.tsx': lines(30),
    'docs/c.md': 'one\ntwo\nthree\n',
    'README.md': '# Changed\n',
  });

  const { summary, scope } = scopeOf(repository);

  assert.equal(summary.depth, 'standard');
  assert.deepEqual(
    summary.units.map((unit) => unit.key),
    ['apps/api', 'apps/web', 'docs', '(root)'],
  );
  assert.deepEqual(scope.units[0].languages, ['typescript']);
});

test('areas beyond the limit of the depth are merged into one', () => {
  const { repository } = createFeatureRepository({
    'a/x.ts': lines(50),
    'b/x.ts': lines(40),
    'c/x.ts': lines(30),
    'd/x.ts': lines(20),
    'e/x.ts': lines(10),
  });

  const { summary } = scopeOf(repository);

  assert.deepEqual(summary.units, [
    { key: 'a', files: 1, lines: 50 },
    { key: 'b', files: 1, lines: 40 },
    { key: 'c', files: 1, lines: 30 },
    { key: '(other)', files: 2, lines: 30 },
  ]);
});

test('lockfiles, build output and the globs of the settings are skipped, and counted', () => {
  const { repository } = createFeatureRepository({
    'src/a.ts': lines(2),
    'bun.lock': 'lock\n',
    'apps/web/dist/bundle.js': 'built\n',
    'src/generated/schema.ts': lines(5),
    '.code-review/config.json': JSON.stringify({ ignore: ['src/generated/**'] }),
  });

  const { summary, scope } = scopeOf(repository);

  assert.equal(summary.skipped, 3);
  assert.deepEqual(scope.skipped.sort(), ['apps/web/dist/bundle.js', 'bun.lock', 'src/generated/schema.ts']);
  assert.equal(summary.stats.files, 2);
});

test('each unit lists only the rules that apply to its files', () => {
  const { repository } = createFeatureRepository({ 'src/a.ts': lines(2) });
  const pluginRoot = pluginWith({ 'rules/core/sample.md': RULE, 'rules/swift/unwrap.md': SWIFT_RULE });

  const { summary, scope } = buildScope({ directory: repository, pluginRoot });

  assert.equal(summary.ruleCount, 1);
  assert.deepEqual(
    scope.units[0].rules.map((rule) => [rule.id, rule.severity, rule.source]),
    [['core/sample', 'warning', 'builtin']],
  );
});

test('a rule of the repository is in force next to the built-in ones', () => {
  const { repository } = createFeatureRepository({
    'src/a.ts': lines(2),
    '.code-review/rules/api/no-raw-sql.md': RULE,
  });

  const { scope } = scopeOf(repository);

  assert.deepEqual(
    scope.units[0].rules.map((rule) => [rule.id, rule.source]),
    [
      ['api/no-raw-sql', 'repository'],
      ['core/sample', 'builtin'],
    ],
  );
});

test('the scope lists where the repository states its conventions, down to the changed directories', () => {
  const repository = createRepository();
  commitFiles(
    repository,
    {
      'biome.json': '{}\n',
      'CONTRIBUTING.md': '# Contributing\n',
      'apps/api/CLAUDE.md': '# API\n',
      'apps/api/package.json': '{}\n',
      'apps/web/CLAUDE.md': '# Web\n',
      '.claude/rules/api/routes.md': '# Routes\n',
      '.github/workflows/ci.yml': 'name: CI\n',
      'docs/STYLE.md': '# Style\n',
    },
    'chore: conventions',
  );
  runGit(repository, 'checkout', '--quiet', '-b', 'feature');
  commitFiles(
    repository,
    { 'apps/api/src/a.ts': lines(2), '.code-review/config.json': JSON.stringify({ conventions: ['docs/STYLE.md'] }) },
    'feat: change',
  );

  const { conventions } = scopeOf(repository).scope;

  assert.deepEqual(conventions.tooling, ['biome.json']);
  assert.deepEqual(conventions.written, [
    'docs/STYLE.md',
    'CONTRIBUTING.md',
    'apps/api/CLAUDE.md',
    '.claude/rules/api/routes.md',
  ]);
  assert.deepEqual(conventions.ci, ['.github/workflows/ci.yml']);
  assert.deepEqual(conventions.manifests, ['apps/api/package.json']);
});

test('the requested depth and base take precedence over the settings', () => {
  const { repository } = createFeatureRepository({ 'src/a.ts': lines(2) });
  runGit(repository, 'branch', 'release', 'main');

  const { summary } = scopeOf(repository, { depth: 'deep', base: 'release' });

  assert.equal(summary.depth, 'deep');
  assert.equal(summary.base, 'release');
});

test('an unknown depth or an unknown base is refused', () => {
  const { repository } = createFeatureRepository({ 'src/a.ts': lines(2) });

  assert.match(scopeOf(repository, { depth: 'huge' }).summary.error, /unknown depth "huge"/);
  assert.match(scopeOf(repository, { base: 'nowhere' }).summary.error, /no base ref found/);
});

test('working mode adds uncommitted and untracked files and is not recordable', () => {
  const { repository } = createFeatureRepository({ 'src/a.ts': lines(2) });
  writeFiles(repository, { 'src/a.ts': lines(3), 'src/new.ts': lines(1) });

  const committed = scopeOf(repository).summary;
  const { summary, scope } = scopeOf(repository, { working: true });

  assert.equal(committed.stats.insertions, 2);
  assert.equal(committed.dirty, true);
  assert.equal(summary.mode, 'working');
  assert.equal(summary.recordable, false);
  assert.equal(summary.diffCommand, `git -C '${repository}' diff ${summary.mergeBase}`);
  assert.deepEqual(scope.units[0].files.map((file) => [file.path, file.status]).sort(), [
    ['src/a.ts', 'A'],
    ['src/new.ts', '?'],
  ]);
});

test('the full scope is written to the file the summary names', () => {
  const { repository, head } = createFeatureRepository({ 'src/a.ts': lines(2) });

  const { summary } = scopeOf(repository);
  const written = JSON.parse(readFileSync(summary.scopeFile, 'utf8'));

  assert.equal(summary.scopeFile, `${repository}/.git/code-review/scope/${head}-branch.json`);
  assert.equal(written.head, head);
  assert.deepEqual(written.commits.length, 1);
  assert.equal(written.units[0].files[0].path, 'src/a.ts');
});
