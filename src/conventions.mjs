import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const TOOLING_FILE_NAMES = [
  '.editorconfig',
  'biome.json',
  'biome.jsonc',
  '.eslintrc',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.json',
  '.eslintrc.yml',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
  '.prettierrc',
  '.prettierrc.json',
  '.prettierrc.js',
  '.prettierrc.yml',
  'prettier.config.js',
  'prettier.config.mjs',
  'tsconfig.json',
  '.clang-tidy',
  '.clang-format',
  '.swiftlint.yml',
  '.swiftformat',
  'detekt.yml',
  '.ktlint',
  'ruff.toml',
  '.ruff.toml',
  '.flake8',
  'mypy.ini',
  '.golangci.yml',
  '.golangci.yaml',
  'rustfmt.toml',
  'clippy.toml',
  '.rubocop.yml',
  'phpcs.xml',
  'analysis_options.yaml',
  'commitlint.config.js',
  'commitlint.config.mjs',
  'commitlint.config.ts',
  '.commitlintrc',
  '.commitlintrc.json',
  '.lintstagedrc',
  '.lintstagedrc.json',
  'lefthook.yml',
  '.pre-commit-config.yaml',
];
const WRITTEN_FILE_NAMES = [
  'CONTRIBUTING.md',
  'CLAUDE.md',
  'AGENTS.md',
  'STYLEGUIDE.md',
  'STYLE.md',
  'CODING_GUIDELINES.md',
  '.cursorrules',
  '.windsurfrules',
];
const WRITTEN_ROOT_FILES = ['.github/CONTRIBUTING.md', '.github/copilot-instructions.md', 'docs/CONTRIBUTING.md'];
const WRITTEN_ROOT_DIRECTORIES = [
  '.claude/rules',
  '.claude/skills',
  '.cursor/rules',
  '.github/instructions',
  'docs/adr',
  'docs/decisions',
  'docs/conventions',
];
const CI_ROOT_FILES = ['.gitlab-ci.yml', 'azure-pipelines.yml', 'bitbucket-pipelines.yml', '.circleci/config.yml'];
const CI_ROOT_DIRECTORIES = ['.github/workflows', '.husky'];
const MANIFEST_FILE_NAMES = [
  'package.json',
  'CMakeLists.txt',
  'vcpkg.json',
  'conanfile.txt',
  'Package.swift',
  'Podfile',
  'build.gradle',
  'build.gradle.kts',
  'pyproject.toml',
  'requirements.txt',
  'go.mod',
  'Cargo.toml',
  'Gemfile',
  'composer.json',
  'pubspec.yaml',
];
const MANIFEST_ROOT_FILES = ['gradle/libs.versions.toml'];
const WRITTEN_EXTENSIONS = ['.md', '.mdc'];
const CI_EXTENSIONS = ['.yml', '.yaml', '.sh', ''];
const GENERATED_HOOKS_SEGMENT = '/_/';
const ROOT_DIRECTORY = '.';

function directoriesToSearch(changedPaths) {
  const directories = new Set([ROOT_DIRECTORY]);
  for (const path of changedPaths) {
    let directory = dirname(path);
    while (directory !== ROOT_DIRECTORY && !directories.has(directory)) {
      directories.add(directory);
      directory = dirname(directory);
    }
  }
  return [...directories].sort();
}

function existingFiles(repository, directories, fileNames) {
  const found = [];
  for (const directory of directories) {
    for (const fileName of fileNames) {
      const path = directory === ROOT_DIRECTORY ? fileName : `${directory}/${fileName}`;
      if (existsSync(join(repository, path))) found.push(path);
    }
  }
  return found;
}

function extensionOf(fileName) {
  const dot = fileName.lastIndexOf('.');
  return dot <= 0 ? '' : fileName.slice(dot);
}

function filesBelow(repository, directory, extensions) {
  const absolute = join(repository, directory);
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) return [];
  return readdirSync(absolute, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && extensions.includes(extensionOf(entry.name)))
    .map((entry) =>
      relative(repository, join(entry.parentPath ?? entry.path, entry.name))
        .split(sep)
        .join('/'),
    )
    .filter((path) => !path.includes(GENERATED_HOOKS_SEGMENT))
    .sort();
}

/** Lists what a repository says about how its code is written: tooling settings, written conventions, CI checks and manifests. */
export function discoverConventionSources(repository, changedPaths, extraConventionFiles) {
  const directories = directoriesToSearch(changedPaths);
  const root = [ROOT_DIRECTORY];
  const configured = extraConventionFiles.filter((path) => existsSync(join(repository, path)));
  return {
    tooling: existingFiles(repository, directories, TOOLING_FILE_NAMES),
    written: [
      ...new Set([
        ...configured,
        ...existingFiles(repository, directories, WRITTEN_FILE_NAMES),
        ...existingFiles(repository, root, WRITTEN_ROOT_FILES),
        ...WRITTEN_ROOT_DIRECTORIES.flatMap((directory) => filesBelow(repository, directory, WRITTEN_EXTENSIONS)),
      ]),
    ],
    ci: [
      ...existingFiles(repository, root, CI_ROOT_FILES),
      ...CI_ROOT_DIRECTORIES.flatMap((directory) => filesBelow(repository, directory, CI_EXTENSIONS)),
    ],
    manifests: [
      ...existingFiles(repository, directories, MANIFEST_FILE_NAMES),
      ...existingFiles(repository, root, MANIFEST_ROOT_FILES),
    ],
  };
}
