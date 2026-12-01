import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const SEGMENT_SEPARATORS = new Set([';', '\n', '&', '|', '(', ')']);
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);
const PUSH_OPTIONS_WITH_VALUE = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);
const PUSH_FLAGS_WITHOUT_BRANCH = new Set(['--delete', '-d', '--tags']);
const PULL_REQUEST_HEAD_OPTIONS = new Set(['--head', '-H']);
const PULL_REQUEST_HEAD_PREFIX = '--head=';
const ENVIRONMENT_ASSIGNMENT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*=/;
const HEREDOC_PATTERN = /(<<-?\s*(['"]?)(\w+)\2)([^\n]*)\n[\s\S]*?\n[ \t]*\3[ \t]*(?=\n|$)/g;
const CURRENT_BRANCH = 'HEAD';

function expandHome(path) {
  return path === '~' || path.startsWith('~/') ? join(homedir(), path.slice(1)) : path;
}

function parseGitWords(words, directory) {
  let repository = directory;
  let index = 0;
  while (index < words.length && words[index].startsWith('-')) {
    if (words[index] === '-C' && words[index + 1]) repository = resolve(repository, expandHome(words[index + 1]));
    index += GIT_OPTIONS_WITH_VALUE.has(words[index]) ? 2 : 1;
  }
  return { repository, subcommand: words[index], args: words.slice(index + 1) };
}

function lastPart(reference) {
  return reference.split(':').pop() || CURRENT_BRANCH;
}

/** Splits a shell command into its simple commands, each as a list of unquoted words. */
export function splitSegments(command) {
  const text = command.replace(HEREDOC_PATTERN, '$1$4');
  const segments = [];
  let words = [];
  let word = '';
  let inWord = false;
  let quote = null;
  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endSegment = () => {
    endWord();
    if (words.length > 0) segments.push(words);
    words = [];
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && index + 1 < text.length) word += text[++index];
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      inWord = true;
    } else if (char === '\\' && index + 1 < text.length) {
      word += text[++index];
      inWord = true;
    } else if (char === ' ' || char === '\t') {
      endWord();
    } else if (SEGMENT_SEPARATORS.has(char)) {
      endSegment();
    } else {
      word += char;
      inWord = true;
    }
  }
  endSegment();
  return segments;
}

/** Lists the commits, pushes and pull request creations of a shell command, each with the directory it runs in. */
export function gitActions(command, workingDirectory) {
  const actions = [];
  let directory = workingDirectory;
  for (const segment of splitSegments(command)) {
    const firstWord = segment.findIndex((word) => !ENVIRONMENT_ASSIGNMENT_PATTERN.test(word));
    if (firstWord === -1) continue;
    const [program, ...rest] = segment.slice(firstWord);
    if (program === 'cd' && rest[0]) {
      directory = resolve(directory, expandHome(rest[0]));
    } else if (program === 'git') {
      const { repository, subcommand, args } = parseGitWords(rest, directory);
      if (subcommand === 'commit' || subcommand === 'push') {
        actions.push({ kind: subcommand, directory: repository, args });
      }
    } else if (program === 'gh' && rest[0] === 'pr' && rest[1] === 'create') {
      actions.push({ kind: 'pr', directory, args: rest.slice(2) });
    }
  }
  return actions;
}

/** Returns the local refs a `git push` publishes, from its arguments; `HEAD` stands for the current branch. */
export function pushedSources(args) {
  const positional = [];
  for (let index = 0; index < args.length; index++) {
    if (PUSH_FLAGS_WITHOUT_BRANCH.has(args[index])) return [];
    if (PUSH_OPTIONS_WITH_VALUE.has(args[index])) index++;
    else if (!args[index].startsWith('-')) positional.push(args[index]);
  }
  const refspecs = positional.slice(1);
  if (refspecs.length === 0) return [CURRENT_BRANCH];
  return refspecs.map((refspec) => refspec.replace(/^\+/, '').split(':')[0]).filter((source) => source !== '');
}

/** Returns the branch a `gh pr create` proposes, from its arguments; `HEAD` stands for the current branch. */
export function pullRequestSources(args) {
  for (let index = 0; index < args.length; index++) {
    if (PULL_REQUEST_HEAD_OPTIONS.has(args[index]) && args[index + 1]) return [lastPart(args[index + 1])];
    if (args[index].startsWith(PULL_REQUEST_HEAD_PREFIX)) {
      return [lastPart(args[index].slice(PULL_REQUEST_HEAD_PREFIX.length))];
    }
  }
  return [CURRENT_BRANCH];
}
