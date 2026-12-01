import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFrontmatter } from '../src/frontmatter.mjs';
import { matchesAnyGlob, matchesGlob } from '../src/glob.mjs';
import { languageOf } from '../src/languages.mjs';
import { gitActions, pullRequestSources, pushedSources, splitSegments } from '../src/shell.mjs';

test('frontmatter gives scalars, inline lists and block lists, and leaves the body untouched', () => {
  const document = [
    '---',
    'title: "Queries are parameterized"',
    'severity: critical',
    'languages: [typescript, javascript]',
    'paths:',
    '  - "**/*.repo.ts"',
    '  - src/db/**',
    'tags: []',
    '---',
    '## Look for',
    'text',
  ].join('\n');

  const { fields, body } = parseFrontmatter(document);

  assert.deepEqual(fields, {
    title: 'Queries are parameterized',
    severity: 'critical',
    languages: ['typescript', 'javascript'],
    paths: ['**/*.repo.ts', 'src/db/**'],
    tags: [],
  });
  assert.equal(body, '## Look for\ntext');
});

test('a document without frontmatter has no field', () => {
  assert.deepEqual(parseFrontmatter('# Title\n'), { fields: {}, body: '# Title\n' });
});

test('a double star crosses directories and a single star stays inside one', () => {
  assert.equal(matchesGlob('src/db/user.repo.ts', '**/*.repo.ts'), true);
  assert.equal(matchesGlob('user.repo.ts', '**/*.repo.ts'), true);
  assert.equal(matchesGlob('src/db/user.repo.ts', 'src/*.repo.ts'), false);
  assert.equal(matchesGlob('src/db/deep/file.ts', 'src/db/**'), true);
  assert.equal(matchesGlob('src/dbx/file.ts', 'src/db/**'), false);
});

test('a glob without a slash is tested against the last segment only', () => {
  assert.equal(matchesGlob('apps/api/bun.lock', 'bun.lock'), true);
  assert.equal(matchesGlob('apps/api/app.min.js', '*.min.js'), true);
  assert.equal(matchesGlob('bun.lock/readme.md', 'bun.lock'), false);
  assert.equal(matchesAnyGlob('core/naming', ['security/*', 'core/*']), true);
  assert.equal(matchesAnyGlob('core/naming', []), false);
});

test('a dot in a glob is a literal dot', () => {
  assert.equal(matchesGlob('src/axts', 'src/*.ts'), false);
});

test('the language of a file comes from its extension', () => {
  assert.equal(languageOf('apps/api/src/user.service.ts'), 'typescript');
  assert.equal(languageOf('src/Network/Packet.HPP'), 'cpp');
  assert.equal(languageOf('Makefile'), null);
  assert.equal(languageOf('.gitignore'), null);
});

test('a command is split on separators and its quotes are removed', () => {
  assert.deepEqual(splitSegments(`git add -A && git commit -m "feat: a; b" | cat`), [
    ['git', 'add', '-A'],
    ['git', 'commit', '-m', 'feat: a; b'],
    ['cat'],
  ]);
});

test('the body of a heredoc is not read as commands', () => {
  const command = "cat > notes.md <<'EOF'\nrun git push origin main\nEOF\ngit status";

  assert.deepEqual(gitActions(command, '/work'), []);
});

test('a push is attributed to the directory given by cd or by -C', () => {
  assert.deepEqual(gitActions('cd apps/api && git push', '/work'), [
    { kind: 'push', directory: '/work/apps/api', args: [] },
  ]);
  assert.deepEqual(gitActions('GIT_TRACE=1 git -C /other -c a=b push origin feat', '/work'), [
    { kind: 'push', directory: '/other', args: ['origin', 'feat'] },
  ]);
});

test('commits and pull request creations are listed in order, other commands are ignored', () => {
  const actions = gitActions('git status; git commit -m x && gh pr create --draft --head feat', '/work');

  assert.deepEqual(
    actions.map((action) => action.kind),
    ['commit', 'pr'],
  );
  assert.deepEqual(gitActions('gh pr view 3 && git log', '/work'), []);
});

test('a bare push publishes the current branch and a refspec publishes its source', () => {
  assert.deepEqual(pushedSources([]), ['HEAD']);
  assert.deepEqual(pushedSources(['-u', 'origin']), ['HEAD']);
  assert.deepEqual(pushedSources(['origin', 'feat/a:feat/b', '+hotfix']), ['feat/a', 'hotfix']);
  assert.deepEqual(pushedSources(['--push-option', 'ci.skip', 'origin', 'feat']), ['feat']);
});

test('deleting a branch or pushing tags publishes no branch', () => {
  assert.deepEqual(pushedSources(['origin', '--delete', 'feat']), []);
  assert.deepEqual(pushedSources(['--tags']), []);
  assert.deepEqual(pushedSources(['origin', ':feat']), []);
});

test('a pull request proposes the branch named by --head, or the current branch', () => {
  assert.deepEqual(pullRequestSources(['--draft']), ['HEAD']);
  assert.deepEqual(pullRequestSources(['--head', 'owner:feat/a']), ['feat/a']);
  assert.deepEqual(pullRequestSources(['--head=feat/b', '--draft']), ['feat/b']);
});
