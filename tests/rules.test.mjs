import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory, writeFiles } from './support/repository.mjs';

process.env.CLAUDE_CONFIG_DIR = temporaryDirectory('code-review-user');

const { DEFAULT_CONFIG, loadConfig, userConfigDirectory } = await import('../src/config.mjs');
const { loadRules, resolveRules, ruleAppliesTo, ruleLayersOf } = await import('../src/rules.mjs');

const NO_OVERRIDES = { disable: [], severity: {}, extra: [] };

function rule(title, severity, extra = '') {
  return `---\ntitle: ${title}\nseverity: ${severity}\n${extra}---\n## Look for\n`;
}

function layersWith(files) {
  const root = temporaryDirectory('code-review-rules');
  writeFiles(root, files);
  return [
    { directory: join(root, 'builtin'), source: 'builtin' },
    { directory: join(root, 'user'), source: 'user' },
    { directory: join(root, 'repository'), source: 'repository' },
  ];
}

test('the id of a rule is its path below the rule directory', () => {
  const [layer] = layersWith({ 'builtin/security/injection.md': rule('Parameterized queries', 'critical') });

  const { rules, problems } = loadRules(layer.directory, layer.source);

  assert.deepEqual(problems, []);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].id, 'security/injection');
  assert.equal(rules[0].source, 'builtin');
});

test('a rule without a valid severity is rejected with a problem that names its file', () => {
  const [layer] = layersWith({
    'builtin/core/a.md': rule('A', 'blocker'),
    'builtin/core/b.md': '---\nseverity: info\n---\n',
    'builtin/README.md': '# Not a rule\n',
  });

  const { rules, problems } = loadRules(layer.directory, layer.source);

  assert.deepEqual(rules, []);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /core\/a\.md: "severity" must be one of critical, warning, info/);
  assert.match(problems[1], /core\/b\.md: missing "title"/);
});

test('a repository rule replaces the built-in rule of the same id', () => {
  const layers = layersWith({
    'builtin/core/naming.md': rule('Built-in naming', 'info'),
    'user/core/naming.md': rule('User naming', 'warning'),
    'repository/core/naming.md': rule('Repository naming', 'critical'),
    'builtin/core/comments.md': rule('Comments', 'info'),
  });

  const { rules } = resolveRules(layers, NO_OVERRIDES);

  assert.deepEqual(
    rules.map((entry) => [entry.id, entry.title, entry.source]),
    [
      ['core/comments', 'Comments', 'builtin'],
      ['core/naming', 'Repository naming', 'repository'],
    ],
  );
});

test('the settings disable rules by glob and change the severity of others', () => {
  const layers = layersWith({
    'builtin/core/naming.md': rule('Naming', 'info'),
    'builtin/core/comments.md': rule('Comments', 'info'),
    'builtin/security/secrets.md': rule('Secrets', 'critical'),
  });

  const { rules, disabled, problems } = resolveRules(layers, {
    disable: ['core/*'],
    severity: { 'security/secrets': 'warning' },
    extra: [],
  });

  assert.deepEqual(disabled, ['core/comments', 'core/naming']);
  assert.deepEqual(
    rules.map((entry) => [entry.id, entry.severity]),
    [['security/secrets', 'warning']],
  );
  assert.deepEqual(problems, []);
});

test('an unknown severity in the settings is reported and leaves the rule as declared', () => {
  const layers = layersWith({ 'builtin/core/naming.md': rule('Naming', 'info') });

  const { rules, problems } = resolveRules(layers, { disable: [], severity: { 'core/naming': 'fatal' }, extra: [] });

  assert.equal(rules[0].severity, 'info');
  assert.match(problems[0], /severity override of "core\/naming" is "fatal"/);
});

test('a rule limited to a language or to paths applies only to the files that match both', () => {
  const [layer] = layersWith({
    'builtin/a.md': rule('Everywhere', 'info'),
    'builtin/b.md': rule('Swift only', 'info', 'languages: [swift]\n'),
    'builtin/c.md': rule('Migrations', 'info', 'languages: [typescript]\npaths: ["**/migrations/**"]\n'),
  });
  const [everywhere, swiftOnly, migrations] = loadRules(layer.directory, layer.source).rules;
  const service = [{ path: 'src/user.service.ts', language: 'typescript' }];
  const migration = [{ path: 'database/migrations/1-init.ts', language: 'typescript' }];

  assert.equal(ruleAppliesTo(everywhere, service), true);
  assert.equal(ruleAppliesTo(swiftOnly, service), false);
  assert.equal(ruleAppliesTo(migrations, service), false);
  assert.equal(ruleAppliesTo(migrations, migration), true);
});

test('rule layers go from the plugin to the user to the repository and its extra directories', () => {
  const layers = ruleLayersOf('/repo', '/plugin', ['docs/review-rules']);

  assert.deepEqual(layers, [
    { directory: '/plugin/rules', source: 'builtin' },
    { directory: join(userConfigDirectory(), 'rules'), source: 'user' },
    { directory: '/repo/.code-review/rules', source: 'repository' },
    { directory: '/repo/docs/review-rules', source: 'repository' },
  ]);
});

test('settings are the defaults when no file exists', () => {
  const { config, sources, problems } = loadConfig(temporaryDirectory('code-review-empty'));

  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.deepEqual(sources, []);
  assert.deepEqual(problems, []);
});

test('the repository settings override the user settings, and lists add up', () => {
  const repository = temporaryDirectory('code-review-settings');
  writeFiles(userConfigDirectory(), {
    'config.json': JSON.stringify({ gate: 'ask', reportLanguage: 'fr', rules: { disable: ['core/naming'] } }),
  });
  writeFiles(repository, {
    '.code-review/config.json': JSON.stringify({
      gate: 'off',
      rules: { disable: ['core/comments'], severity: { 'core/reuse': 'critical' } },
    }),
  });

  const { config, sources } = loadConfig(repository);

  assert.equal(config.gate, 'off');
  assert.equal(config.reportLanguage, 'fr');
  assert.equal(config.auto, 'run');
  assert.deepEqual(config.rules, {
    disable: ['core/naming', 'core/comments'],
    severity: { 'core/reuse': 'critical' },
    extra: [],
  });
  assert.equal(sources.length, 2);
});

test('a value outside the allowed ones is reported as a problem', () => {
  const repository = temporaryDirectory('code-review-settings');
  writeFiles(repository, { '.code-review/config.json': JSON.stringify({ depth: 'huge' }) });

  assert.deepEqual(loadConfig(repository).problems.slice(-1), [
    '"depth" is "huge", expected one of: auto, quick, standard, deep',
  ]);
});

test('settings that are not valid JSON stop with an error that names the file', () => {
  const repository = temporaryDirectory('code-review-settings');
  writeFiles(repository, { '.code-review/config.json': '{ gate: off }' });

  assert.throws(() => loadConfig(repository), /Invalid review settings in .*\.code-review\/config\.json/);
});
