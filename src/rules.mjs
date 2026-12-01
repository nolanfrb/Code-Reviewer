import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { REPOSITORY_CONFIG_DIRECTORY, userConfigDirectory } from './config.mjs';
import { parseFrontmatter } from './frontmatter.mjs';
import { matchesAnyGlob } from './glob.mjs';

const RULES_DIRECTORY = 'rules';
const RULE_EXTENSION = '.md';
const IGNORED_FILE_NAMES = new Set(['README.md']);

/** Severities a rule may declare, from the most to the least serious. */
export const RULE_SEVERITIES = ['critical', 'warning', 'info'];

function listRuleFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(RULE_EXTENSION) && !IGNORED_FILE_NAMES.has(entry.name))
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name))
    .sort();
}

function asList(value) {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function readRule(file, directory, source) {
  const { fields } = parseFrontmatter(readFileSync(file, 'utf8'));
  const id = relative(directory, file).slice(0, -RULE_EXTENSION.length).split(sep).join('/');
  const problems = [];
  if (typeof fields.title !== 'string' || fields.title === '') problems.push(`${file}: missing "title"`);
  if (!RULE_SEVERITIES.includes(fields.severity)) {
    problems.push(`${file}: "severity" must be one of ${RULE_SEVERITIES.join(', ')}`);
  }
  const rule = {
    id,
    title: fields.title,
    severity: fields.severity,
    languages: asList(fields.languages),
    paths: asList(fields.paths),
    tags: asList(fields.tags),
    source,
    file,
  };
  return { rule, problems };
}

function applyOverrides(rules, ruleSettings) {
  const problems = [];
  const active = [];
  const disabled = [];
  for (const rule of rules) {
    if (matchesAnyGlob(rule.id, ruleSettings.disable)) {
      disabled.push(rule.id);
      continue;
    }
    const override = ruleSettings.severity[rule.id];
    if (override !== undefined && !RULE_SEVERITIES.includes(override)) {
      problems.push(
        `severity override of "${rule.id}" is "${override}", expected one of ${RULE_SEVERITIES.join(', ')}`,
      );
    }
    active.push(RULE_SEVERITIES.includes(override) ? { ...rule, severity: override } : rule);
  }
  return { active, disabled, problems };
}

/** Loads every valid rule of a directory; a rule's id is its path below that directory, without the extension. */
export function loadRules(directory, source) {
  const rules = [];
  const problems = [];
  for (const file of listRuleFiles(directory)) {
    const loaded = readRule(file, directory, source);
    problems.push(...loaded.problems);
    if (loaded.problems.length === 0) rules.push(loaded.rule);
  }
  return { rules, problems };
}

/** Builds the rule set of a repository: later layers replace earlier rules of the same id, then the settings disable or reweigh them. */
export function resolveRules(layers, ruleSettings) {
  const byId = new Map();
  const problems = [];
  for (const layer of layers) {
    const loaded = loadRules(layer.directory, layer.source);
    problems.push(...loaded.problems);
    for (const rule of loaded.rules) byId.set(rule.id, rule);
  }
  const ordered = [...byId.values()].sort((left, right) => left.id.localeCompare(right.id));
  const overridden = applyOverrides(ordered, ruleSettings);
  return { rules: overridden.active, disabled: overridden.disabled, problems: [...problems, ...overridden.problems] };
}

/** Lists where the rules of a repository come from, from the lowest to the highest precedence. */
export function ruleLayersOf(repository, pluginRoot, extraDirectories) {
  return [
    { directory: join(pluginRoot, RULES_DIRECTORY), source: 'builtin' },
    { directory: join(userConfigDirectory(), RULES_DIRECTORY), source: 'user' },
    { directory: join(repository, REPOSITORY_CONFIG_DIRECTORY, RULES_DIRECTORY), source: 'repository' },
    ...extraDirectories.map((directory) => ({ directory: resolve(repository, directory), source: 'repository' })),
  ];
}

/** Tells whether a rule concerns at least one file of a list of `{ path, language }`. */
export function ruleAppliesTo(rule, files) {
  const languageMatches = rule.languages.length === 0 || files.some((file) => rule.languages.includes(file.language));
  const pathMatches = rule.paths.length === 0 || files.some((file) => matchesAnyGlob(file.path, rule.paths));
  return languageMatches && pathMatches;
}
