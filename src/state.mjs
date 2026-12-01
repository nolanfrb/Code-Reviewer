import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { userConfigDirectory } from './config.mjs';
import { commonGitDir } from './git.mjs';

const STATE_DIRECTORY_NAME = 'code-review';
const REVIEWS_DIRECTORY = 'reviews';
const ASKED_DIRECTORY = 'asked';
const SCOPES_DIRECTORY = 'scope';
const SESSIONS_DIRECTORY = 'sessions';
const SESSION_RETENTION_MILLISECONDS = 14 * 24 * 60 * 60 * 1000;
const UNSAFE_FILE_NAME_CHARACTERS = /[^\w-]/g;

/** Verdicts a review may record, from the most to the least favorable. */
export const VERDICTS = ['GO', 'GO-with-changes', 'NO-GO'];

/** Verdict that keeps a branch from being published. */
export const BLOCKING_VERDICT = 'NO-GO';

function sessionsDirectory() {
  const directory = join(userConfigDirectory(), SESSIONS_DIRECTORY);
  mkdirSync(directory, { recursive: true });
  return directory;
}

function sessionFile(sessionId) {
  return join(sessionsDirectory(), sessionId.replace(UNSAFE_FILE_NAME_CHARACTERS, '_'));
}

function forgetOldSessions(now) {
  const directory = sessionsDirectory();
  for (const name of readdirSync(directory)) {
    const file = join(directory, name);
    if (now - statSync(file).mtimeMs > SESSION_RETENTION_MILLISECONDS) unlinkSync(file);
  }
}

/** Returns the directory, inside the shared git directory, where the reviews of a repository are kept. */
export function reviewStateDirectory(repositoryDirectory) {
  const common = commonGitDir(repositoryDirectory);
  if (common === null) return null;
  const state = join(common, STATE_DIRECTORY_NAME);
  for (const name of [REVIEWS_DIRECTORY, ASKED_DIRECTORY, SCOPES_DIRECTORY]) {
    mkdirSync(join(state, name), { recursive: true });
  }
  return state;
}

/** Reads the review recorded for a commit, or null when there is none. */
export function readReview(state, head) {
  const file = join(state, REVIEWS_DIRECTORY, `${head}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

/** Records the review of a commit and returns the file that holds it. */
export function writeReview(state, head, review) {
  const file = join(state, REVIEWS_DIRECTORY, `${head}.json`);
  writeFileSync(file, `${JSON.stringify(review, null, 2)}\n`);
  return file;
}

/** Tells whether the end-of-turn reminder was already given for a commit. */
export function wasAsked(state, head) {
  return existsSync(join(state, ASKED_DIRECTORY, head));
}

/** Remembers that the end-of-turn reminder was given for a commit. */
export function markAsked(state, head) {
  writeFileSync(join(state, ASKED_DIRECTORY, head), '');
}

/** Returns the path of the file that describes the scope of a review. */
export function scopeFilePath(state, head, mode) {
  return join(state, SCOPES_DIRECTORY, `${head}-${mode}.json`);
}

/** Lists the repositories in which a session committed. */
export function sessionRepositories(sessionId) {
  const file = sessionFile(sessionId);
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
}

/** Remembers that a session committed in a repository. */
export function trackSessionRepository(sessionId, repository, now) {
  const repositories = new Set([...sessionRepositories(sessionId), repository]);
  writeFileSync(sessionFile(sessionId), `${[...repositories].join('\n')}\n`);
  forgetOldSessions(now);
}
