import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { commitOf, git, repositoryRoot, resolveBase } from './git.mjs';
import { handleHook } from './hook.mjs';
import { resolveRules, ruleLayersOf } from './rules.mjs';
import { buildScope } from './scope.mjs';
import { readReview, reviewStateDirectory, VERDICTS, writeReview } from './state.mjs';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FLAG_OPTIONS = new Set(['working', 'json']);
const OPTION_PREFIX = '--';
const STANDARD_INPUT = 0;
const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;
const FINDING_COUNTS = ['critical', 'warning', 'info'];
const USAGE = `Usage: code-review <command> [options]

Commands:
  scope   --repo <path> [--base <ref>] [--depth auto|quick|standard|deep] [--working]
          Describe what a review covers and print a JSON summary.
  record  --repo <path> --head <sha> --verdict GO|GO-with-changes|NO-GO
          [--critical <n>] [--warning <n>] [--info <n>]
          Record the verdict of a review for a commit.
  rules   [--repo <path>] [--json]
          List the rules in force for a repository, with their source and severity.
  status  [--repo <path>]
          Show the branch, its base and the review recorded for its HEAD.
  hook    gate|track|remind
          Answer a Claude Code hook event read from standard input.
`;

function parseOptions(argv) {
  const options = {};
  const positionals = [];
  for (let index = 0; index < argv.length; index++) {
    const word = argv[index];
    if (!word.startsWith(OPTION_PREFIX)) positionals.push(word);
    else if (FLAG_OPTIONS.has(word.slice(OPTION_PREFIX.length))) options[word.slice(OPTION_PREFIX.length)] = true;
    else options[word.slice(OPTION_PREFIX.length)] = argv[++index];
  }
  return { options, positionals };
}

function print(value) {
  process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`);
}

function fail(message, exitCode) {
  process.stderr.write(`${message}\n`);
  return exitCode;
}

function repositoryOf(options) {
  return repositoryRoot(options.repo ?? process.cwd());
}

function runScope({ options }) {
  const { summary } = buildScope({
    directory: resolve(options.repo ?? process.cwd()),
    base: options.base,
    depth: options.depth,
    working: options.working === true,
    pluginRoot: PLUGIN_ROOT,
  });
  print(summary);
  return summary.ok ? EXIT_SUCCESS : EXIT_FAILURE;
}

function runRecord({ options }, now) {
  const repository = repositoryOf(options);
  if (repository === null) return fail('record: --repo is not inside a git repository', EXIT_USAGE);
  if (!VERDICTS.includes(options.verdict))
    return fail(`record: --verdict must be one of ${VERDICTS.join(', ')}`, EXIT_USAGE);
  const head = options.head ? commitOf(repository, options.head) : null;
  if (head === null) return fail(`record: --head "${options.head}" is not a commit of ${repository}`, EXIT_USAGE);
  const counts = Object.fromEntries(FINDING_COUNTS.map((name) => [name, Number(options[name] ?? 0)]));
  const review = { head, verdict: options.verdict, ...counts, recordedAt: new Date(now).toISOString() };
  const file = writeReview(reviewStateDirectory(repository), head, review);
  print({ recorded: true, file, ...review });
  return EXIT_SUCCESS;
}

function formatRule(rule) {
  const scope = [...rule.languages, ...rule.paths].join(', ') || 'every file';
  return `${rule.severity.padEnd(9)}${rule.source.padEnd(12)}${rule.id}  (${scope})`;
}

function runRules({ options }) {
  const repository = repositoryOf(options);
  if (repository === null) return fail('rules: not inside a git repository', EXIT_USAGE);
  const { config, sources } = loadConfig(repository);
  const resolved = resolveRules(ruleLayersOf(repository, PLUGIN_ROOT, config.rules.extra), config.rules);
  if (options.json) {
    print({ ...resolved, settings: sources });
    return EXIT_SUCCESS;
  }
  print(`${'SEVERITY'.padEnd(9)}${'SOURCE'.padEnd(12)}RULE`);
  for (const rule of resolved.rules) print(formatRule(rule));
  print(`\n${resolved.rules.length} rule(s) in force, ${resolved.disabled.length} disabled.`);
  if (resolved.disabled.length > 0) print(`Disabled: ${resolved.disabled.join(', ')}`);
  for (const problem of resolved.problems) print(`Problem: ${problem}`);
  print(`Settings read from: ${sources.join(', ') || 'defaults only'}`);
  return EXIT_SUCCESS;
}

function runStatus({ options }) {
  const repository = repositoryOf(options);
  if (repository === null) return fail('status: not inside a git repository', EXIT_USAGE);
  const { config, sources, problems } = loadConfig(repository);
  const head = commitOf(repository, 'HEAD');
  print({
    repo: repository,
    branch: git(repository, 'rev-parse', '--abbrev-ref', 'HEAD'),
    head,
    base: resolveBase(repository, config.base),
    review: readReview(reviewStateDirectory(repository), head),
    enabled: config.enabled,
    auto: config.auto,
    gate: config.gate,
    settings: sources,
    problems,
  });
  return EXIT_SUCCESS;
}

function runHook({ positionals }, now) {
  const text = readFileSync(STANDARD_INPUT, 'utf8');
  const output = handleHook(positionals[0], text.trim() === '' ? {} : JSON.parse(text), now);
  if (output !== null) print(JSON.stringify(output));
  return EXIT_SUCCESS;
}

const COMMANDS = {
  scope: runScope,
  record: runRecord,
  rules: runRules,
  status: runStatus,
  hook: runHook,
};

/** Runs the command line of the plugin and returns its exit code. */
export function main(argv, now) {
  const [name, ...rest] = argv;
  const command = COMMANDS[name];
  if (command === undefined) {
    process.stdout.write(USAGE);
    return name === undefined || name === 'help' || name === '--help' ? EXIT_SUCCESS : EXIT_USAGE;
  }
  try {
    return command(parseOptions(rest), now);
  } catch (error) {
    return fail(`code-review ${name}: ${error.message}`, EXIT_FAILURE);
  }
}
