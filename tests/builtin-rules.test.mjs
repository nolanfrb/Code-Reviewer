import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../src/config.mjs';
import { parseFrontmatter } from '../src/frontmatter.mjs';
import { languageOf } from '../src/languages.mjs';
import { loadRules } from '../src/rules.mjs';

const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_SECTIONS = ['## Look for', '## Why', '## Example'];
const LANGUAGE_PACKS_FOLDER = 'languages';
const README_RULE_BADGE = /built--in%20rules-(\d+)-/;
const README_RULE_SENTENCE = /^(\d+) rules are built in/m;
const README_PACK_ROW = /^\| \[`([^`]+)`\]\(rules\/[^)]+\) \| (\d+) \|/gm;
const SAMPLE_FILE_BY_LANGUAGE = {
  typescript: 'a.ts',
  javascript: 'a.js',
  c: 'a.c',
  cpp: 'a.cpp',
  swift: 'a.swift',
  kotlin: 'a.kt',
};

const { rules, problems } = loadRules(join(PLUGIN_ROOT, 'rules'), 'builtin');

function readJson(path) {
  return JSON.parse(readFileSync(join(PLUGIN_ROOT, path), 'utf8'));
}

function packOf(ruleId) {
  const segments = ruleId.split('/');
  return segments.slice(0, segments[0] === LANGUAGE_PACKS_FOLDER ? 2 : 1).join('/');
}

function ruleCountByPack() {
  const counts = {};
  for (const rule of rules) counts[packOf(rule.id)] = (counts[packOf(rule.id)] ?? 0) + 1;
  return counts;
}

test('every built-in rule file is a valid rule', () => {
  assert.deepEqual(problems, []);
  assert.ok(rules.length > 0);
});

test('every built-in rule says what to look for, why, and gives an example', () => {
  for (const rule of rules) {
    const { body } = parseFrontmatter(readFileSync(rule.file, 'utf8'));
    for (const section of REQUIRED_SECTIONS) assert.ok(body.includes(section), `${rule.id} lacks "${section}"`);
  }
});

test('a built-in rule only names languages the plugin can detect', () => {
  for (const rule of rules) {
    for (const language of rule.languages) {
      assert.equal(languageOf(SAMPLE_FILE_BY_LANGUAGE[language] ?? ''), language, `${rule.id} names "${language}"`);
    }
  }
});

test('a rule filed under a language folder is limited to languages', () => {
  for (const rule of rules.filter((entry) => entry.id.startsWith('languages/'))) {
    assert.ok(rule.languages.length > 0, `${rule.id} applies to every language`);
  }
});

test('the readme states the real number of built-in rules, in total and per pack', () => {
  const readme = readFileSync(join(PLUGIN_ROOT, 'README.md'), 'utf8');
  const statedByPack = Object.fromEntries(
    [...readme.matchAll(README_PACK_ROW)].map(([, pack, count]) => [pack, Number(count)]),
  );

  assert.equal(Number(readme.match(README_RULE_BADGE)?.[1]), rules.length);
  assert.equal(Number(readme.match(README_RULE_SENTENCE)?.[1]), rules.length);
  assert.deepEqual(statedByPack, ruleCountByPack());
});

test('the plugin, the marketplace and the package agree on the name and the version', () => {
  const plugin = readJson('.claude-plugin/plugin.json');
  const marketplace = readJson('.claude-plugin/marketplace.json');
  const manifest = readJson('package.json');

  assert.equal(plugin.name, 'code-reviewer');
  assert.equal(marketplace.plugins[0].name, plugin.name);
  assert.equal(manifest.version, plugin.version);
});

test('the settings schema describes exactly the settings that exist', () => {
  const schema = readJson('schema/config.schema.json');
  const documented = Object.keys(schema.properties).filter((key) => key !== '$schema');

  assert.deepEqual(documented.sort(), Object.keys(DEFAULT_CONFIG).sort());
  assert.deepEqual(Object.keys(schema.properties.rules.properties).sort(), Object.keys(DEFAULT_CONFIG.rules).sort());
  for (const key of documented.filter((name) => name !== 'rules')) {
    assert.deepEqual(schema.properties[key].default, DEFAULT_CONFIG[key], `default of "${key}"`);
  }
  for (const [key, value] of Object.entries(DEFAULT_CONFIG.rules)) {
    assert.deepEqual(schema.properties.rules.properties[key].default, value, `default of "rules.${key}"`);
  }
});

test('every hook runs the executable of the plugin with a mode it knows', async () => {
  const { HOOK_MODES } = await import('../src/hook.mjs');
  const handlers = Object.values(readJson('hooks/hooks.json').hooks).flatMap((groups) =>
    groups.flatMap((group) => group.hooks),
  );

  assert.ok(handlers.length > 0);
  for (const handler of handlers) {
    assert.equal(handler.command, 'node');
    assert.match(handler.args[0], /^\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/code-review$/);
    assert.equal(handler.args[1], 'hook');
    assert.ok(HOOK_MODES.includes(handler.args[2]), `unknown mode "${handler.args[2]}"`);
  }
});
