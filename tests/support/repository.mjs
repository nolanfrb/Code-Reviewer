import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const IDENTITY = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false'];

/** Creates an empty temporary directory and returns its real path. */
export function temporaryDirectory(prefix) {
  return realpathSync(mkdtempSync(join(tmpdir(), `${prefix}-`)));
}

/** Runs a git command in a repository and returns its trimmed output. */
export function runGit(repository, ...args) {
  return execFileSync('git', ['-C', repository, ...IDENTITY, ...args], { encoding: 'utf8' }).trim();
}

/** Writes files, given as a map of relative path to content, below a directory. */
export function writeFiles(directory, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), content);
  }
}

/** Writes files in a repository and commits them; returns the new commit. */
export function commitFiles(repository, files, message) {
  writeFiles(repository, files);
  runGit(repository, 'add', '--all');
  runGit(repository, 'commit', '--quiet', '--message', message);
  return runGit(repository, 'rev-parse', 'HEAD');
}

/** Creates a repository whose `main` branch holds one commit. */
export function createRepository() {
  const repository = temporaryDirectory('code-review-repo');
  runGit(repository, 'init', '--quiet', '--initial-branch=main');
  commitFiles(repository, { 'README.md': '# Sample\n' }, 'chore: start');
  return repository;
}

/** Creates a repository with a `feature` branch one commit ahead of `main`, checked out. */
export function createFeatureRepository(files) {
  const repository = createRepository();
  runGit(repository, 'checkout', '--quiet', '-b', 'feature');
  const head = commitFiles(repository, files, 'feat: change');
  return { repository, head };
}
