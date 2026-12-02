import { spawnSync } from 'node:child_process';
import { isAbsolute, resolve } from 'node:path';

const OUTPUT_LIMIT_BYTES = 64 * 1024 * 1024;
const REMOTE_PREFIX_PATTERN = /^[^/]+\//;
const FALLBACK_BASES = ['origin/main', 'origin/master', 'main', 'master'];

/** Runs a git command in a directory and returns its output without the trailing newline, or null when it fails. */
export function git(dir, ...args) {
  const result = spawnSync('git', ['-C', dir, '-c', 'core.quotepath=off', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: OUTPUT_LIMIT_BYTES,
  });
  return result.status === 0 ? result.stdout.replace(/\r?\n$/, '') : null;
}

/** Returns the top-level directory of the checkout that contains a directory, or null outside a repository. */
export function repositoryRoot(dir) {
  return git(dir, 'rev-parse', '--show-toplevel');
}

/** Returns the absolute git directory shared by every worktree of a checkout. */
export function commonGitDir(dir) {
  const common = git(dir, 'rev-parse', '--git-common-dir');
  if (common === null) return null;
  return isAbsolute(common) ? common : resolve(dir, common);
}

/** Resolves a ref to a full commit SHA, or null when it names no commit. */
export function commitOf(dir, ref) {
  return git(dir, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
}

/** Picks the ref a branch is compared with: the configured one, else the remote default branch, else a usual name. */
export function resolveBase(dir, configuredBase) {
  if (configuredBase) return commitOf(dir, configuredBase) ? configuredBase : null;
  const remoteDefault = git(dir, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD');
  const candidates = remoteDefault ? [remoteDefault, ...FALLBACK_BASES] : FALLBACK_BASES;
  return candidates.find((candidate) => commitOf(dir, candidate) !== null) ?? null;
}

/** Returns the branch name a base ref stands for, without its remote. */
export function branchNameOfBase(dir, base) {
  const isRemoteRef = commitOf(dir, `refs/remotes/${base}`) !== null;
  return isRemoteRef ? base.replace(REMOTE_PREFIX_PATTERN, '') : base;
}

/** Tells whether the tracked files of a checkout carry no uncommitted change. */
export function hasCleanTrackedTree(dir) {
  return git(dir, 'status', '--porcelain', '--untracked-files=no') === '';
}
