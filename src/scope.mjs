import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.mjs';
import { discoverConventionSources } from './conventions.mjs';
import { commitOf, git, hasCleanTrackedTree, repositoryRoot, resolveBase } from './git.mjs';
import { matchesAnyGlob } from './glob.mjs';
import { languageOf } from './languages.mjs';
import { resolveRules, ruleAppliesTo, ruleLayersOf } from './rules.mjs';
import { reviewStateDirectory, scopeFilePath } from './state.mjs';

const METHOD_FILE = join('review', 'method.md');
const GENERATED_FILE_GLOBS = [
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'yarn.lock',
  'pnpm-lock.yaml',
  'Cargo.lock',
  'Gemfile.lock',
  'poetry.lock',
  'uv.lock',
  'composer.lock',
  'Podfile.lock',
  'Package.resolved',
  'go.sum',
  '*.min.js',
  '*.min.css',
  '*.map',
  '*.snap',
  '**/dist/**',
  '**/build/**',
  '**/node_modules/**',
  '**/vendor/**',
];
const WORKSPACE_PARENT_DIRECTORIES = new Set(['apps', 'packages', 'services', 'libs', 'modules', 'crates', 'plugins']);
const ROOT_UNIT = '(root)';
const OTHER_UNIT = '(other)';
const WHOLE_DIFF_UNIT = '(all)';
const MAXIMUM_UNITS = { quick: 1, standard: 4, deep: 6 };
const QUICK_DEPTH_LIMITS = { files: 3, lines: 80 };
const MAXIMUM_LISTED_COMMITS = 50;
const UNTRACKED_STATUS = '?';
const BINARY_MARKER = '-';
const BRANCH_MODE = 'branch';
const WORKING_MODE = 'working';

function shellQuote(text) {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

function describeFile(path, status, added, deleted) {
  const binary = added === BINARY_MARKER;
  return {
    path,
    status,
    added: binary ? 0 : Number(added),
    deleted: binary ? 0 : Number(deleted),
    binary,
    language: languageOf(path),
  };
}

function trackedChanges(repository, revisions) {
  const statuses = new Map();
  for (const line of (git(repository, 'diff', '--no-renames', '--name-status', ...revisions) ?? '').split('\n')) {
    const [status, path] = line.split('\t');
    if (path) statuses.set(path, status);
  }
  const files = [];
  for (const line of (git(repository, 'diff', '--no-renames', '--numstat', ...revisions) ?? '').split('\n')) {
    const [added, deleted, path] = line.split('\t');
    if (path) files.push(describeFile(path, statuses.get(path) ?? 'M', added, deleted));
  }
  return files;
}

function untrackedFiles(repository) {
  return (git(repository, 'ls-files', '--others', '--exclude-standard') ?? '')
    .split('\n')
    .filter(Boolean)
    .map((path) => describeFile(path, UNTRACKED_STATUS, '0', '0'));
}

function unitKeyOf(path) {
  const segments = path.split('/');
  if (segments.length === 1) return ROOT_UNIT;
  const isWorkspaceMember = WORKSPACE_PARENT_DIRECTORIES.has(segments[0]) && segments.length > 2;
  return isWorkspaceMember ? `${segments[0]}/${segments[1]}` : segments[0];
}

function changedLines(files) {
  return files.reduce((total, file) => total + file.added + file.deleted, 0);
}

function groupByUnit(files, maximumUnits) {
  if (files.length === 0) return [];
  if (maximumUnits === 1) return [{ key: WHOLE_DIFF_UNIT, files }];
  const groups = new Map();
  for (const file of files) {
    const key = unitKeyOf(file.path);
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  const units = [...groups.entries()]
    .map(([key, unitFiles]) => ({ key, files: unitFiles }))
    .sort((left, right) => changedLines(right.files) - changedLines(left.files) || left.key.localeCompare(right.key));
  if (units.length <= maximumUnits) return units;
  const kept = units.slice(0, maximumUnits - 1);
  const merged = units.slice(maximumUnits - 1).flatMap((unit) => unit.files);
  return [...kept, { key: OTHER_UNIT, files: merged }];
}

function resolveDepth(requested, files) {
  if (requested !== 'auto') return requested;
  const isSmall = files.length <= QUICK_DEPTH_LIMITS.files && changedLines(files) <= QUICK_DEPTH_LIMITS.lines;
  return isSmall ? 'quick' : 'standard';
}

function describeUnit(unit, rules) {
  return {
    key: unit.key,
    lines: changedLines(unit.files),
    languages: [...new Set(unit.files.map((file) => file.language).filter(Boolean))].sort(),
    files: unit.files,
    rules: rules
      .filter((rule) => ruleAppliesTo(rule, unit.files))
      .map(({ id, title, severity, source, file }) => ({ id, title, severity, source, file })),
  };
}

function summarize(scope) {
  return {
    ok: true,
    empty: scope.units.length === 0,
    repo: scope.repo,
    branch: scope.branch,
    head: scope.head,
    base: scope.base,
    mergeBase: scope.mergeBase,
    mode: scope.mode,
    dirty: scope.dirty,
    recordable: scope.mode === BRANCH_MODE,
    diffCommand: scope.diffCommand,
    depth: scope.depth,
    stats: scope.stats,
    units: scope.units.map((unit) => ({ key: unit.key, files: unit.files.length, lines: unit.lines })),
    ruleCount: new Set(scope.units.flatMap((unit) => unit.rules.map((rule) => rule.id))).size,
    skipped: scope.skipped.length,
    research: scope.config.research,
    model: scope.config.model,
    gates: scope.config.gates,
    reportLanguage: scope.config.reportLanguage,
    problems: scope.problems,
    scopeFile: scope.scopeFile,
    methodFile: scope.methodFile,
  };
}

function failure(error) {
  return { summary: { ok: false, error }, scope: null };
}

/** Describes what a review covers: the diff, its areas, the rules that apply and where the repository states its conventions. */
export function buildScope({ directory, base: requestedBase, depth: requestedDepth, working, pluginRoot }) {
  const repository = repositoryRoot(directory);
  if (repository === null) return failure(`${directory} is not inside a git repository`);
  const { config, sources: configFiles, problems: configProblems } = loadConfig(repository);
  const base = resolveBase(repository, requestedBase ?? config.base);
  if (base === null) return failure('no base ref found: pass --base <ref> or set "base" in the review settings');
  const head = commitOf(repository, 'HEAD');
  const mergeBase = git(repository, 'merge-base', base, 'HEAD');
  if (head === null || mergeBase === null) return failure(`HEAD and ${base} have no common commit`);

  const mode = working ? WORKING_MODE : BRANCH_MODE;
  const revisions = working ? [mergeBase] : [mergeBase, head];
  const changed = [...trackedChanges(repository, revisions), ...(working ? untrackedFiles(repository) : [])];
  const ignoredGlobs = [...GENERATED_FILE_GLOBS, ...config.ignore];
  const isSkipped = (file) => file.binary || matchesAnyGlob(file.path, ignoredGlobs);
  const reviewable = changed.filter((file) => !isSkipped(file));
  const depth = resolveDepth(requestedDepth ?? config.depth, reviewable);
  if (!(depth in MAXIMUM_UNITS)) return failure(`unknown depth "${depth}": use auto, quick, standard or deep`);
  const resolved = resolveRules(ruleLayersOf(repository, pluginRoot, config.rules.extra), config.rules);
  const state = reviewStateDirectory(repository);

  const scope = {
    repo: repository,
    branch: git(repository, 'rev-parse', '--abbrev-ref', 'HEAD'),
    head,
    base,
    mergeBase,
    mode,
    dirty: !hasCleanTrackedTree(repository),
    diffCommand: `git -C ${shellQuote(repository)} diff ${revisions.join(' ')}`,
    depth,
    stats: {
      files: reviewable.length,
      insertions: reviewable.reduce((total, file) => total + file.added, 0),
      deletions: reviewable.reduce((total, file) => total + file.deleted, 0),
    },
    commits: (git(repository, 'log', '--oneline', `-${MAXIMUM_LISTED_COMMITS}`, `${mergeBase}..${head}`) ?? '')
      .split('\n')
      .filter(Boolean),
    units: groupByUnit(reviewable, MAXIMUM_UNITS[depth]).map((unit) => describeUnit(unit, resolved.rules)),
    skipped: changed.filter(isSkipped).map((file) => file.path),
    disabledRules: resolved.disabled,
    conventions: discoverConventionSources(
      repository,
      reviewable.map((file) => file.path),
      config.conventions,
    ),
    config,
    configFiles,
    problems: [...configProblems, ...resolved.problems],
    scopeFile: scopeFilePath(state, head, mode),
    methodFile: join(pluginRoot, METHOD_FILE),
  };
  writeFileSync(scope.scopeFile, `${JSON.stringify(scope, null, 2)}\n`);
  return { summary: summarize(scope), scope };
}
