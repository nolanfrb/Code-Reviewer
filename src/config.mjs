import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CONFIG_FILE_NAME = 'config.json';
const USER_DIRECTORY_NAME = 'code-review';
const ALLOWED_VALUES = {
  depth: ['auto', 'quick', 'standard', 'deep'],
  auto: ['run', 'ask', 'off'],
  gate: ['block', 'ask', 'off'],
};

/** Name of the directory, at the root of a repository, that holds its review settings and local rules. */
export const REPOSITORY_CONFIG_DIRECTORY = '.code-review';

/** Settings applied when neither the user nor the repository overrides them. */
export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  base: null,
  depth: 'auto',
  auto: 'run',
  gate: 'block',
  research: true,
  model: null,
  reportLanguage: 'en',
  gates: [],
  ignore: [],
  conventions: [],
  rules: { disable: [], severity: {}, extra: [] },
});

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeLayer(base, layer) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(layer)) {
    const current = merged[key];
    if (Array.isArray(current) && Array.isArray(value)) merged[key] = [...new Set([...current, ...value])];
    else if (isPlainObject(current) && isPlainObject(value)) merged[key] = mergeLayer(current, value);
    else merged[key] = value;
  }
  return merged;
}

function readLayer(file) {
  if (!existsSync(file)) return null;
  try {
    const layer = JSON.parse(readFileSync(file, 'utf8'));
    if (!isPlainObject(layer)) throw new Error('the top level must be an object');
    return layer;
  } catch (error) {
    throw new Error(`Invalid review settings in ${file}: ${error.message}`);
  }
}

function findProblems(config) {
  const problems = [];
  for (const [key, allowed] of Object.entries(ALLOWED_VALUES)) {
    if (!allowed.includes(config[key])) {
      problems.push(`"${key}" is "${config[key]}", expected one of: ${allowed.join(', ')}`);
    }
  }
  return problems;
}

/** Returns the user-level directory that holds personal rules and settings. */
export function userConfigDirectory() {
  const claudeDirectory = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  return join(claudeDirectory, USER_DIRECTORY_NAME);
}

/** Loads the settings of a repository: defaults, then the user's file, then the repository's file. */
export function loadConfig(repositoryDirectory) {
  const files = [
    join(userConfigDirectory(), CONFIG_FILE_NAME),
    join(repositoryDirectory, REPOSITORY_CONFIG_DIRECTORY, CONFIG_FILE_NAME),
  ];
  let config = DEFAULT_CONFIG;
  const sources = [];
  for (const file of files) {
    const layer = readLayer(file);
    if (layer === null) continue;
    config = mergeLayer(config, layer);
    sources.push(file);
  }
  return { config, sources, problems: findProblems(config) };
}
