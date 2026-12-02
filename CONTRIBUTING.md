# Contributing

Thank you for helping. This page says how to set the project up, what a good change looks like and
how it gets merged.

## Set up

You need Node.js 22 or later, [Bun](https://bun.sh), git, and Claude Code if you want to run the
plugin. Bun installs the tooling and runs the scripts. The plugin itself runs on Node.js, so the
tests do too.

```bash
bun install
```

```bash
bun run check
```

`bun run check` runs Biome (lint and format) and the tests. Both must pass before a pull request
is opened. `bun run format` fixes what Biome can fix.

`bun run test` runs the suites on Node.js. `bun test`, without `run`, starts Bun's own test runner
instead: the suites pass there too, but the CI only counts Node.js.

To try the plugin from your checkout without installing it:

```bash
claude --plugin-dir .
```

```bash
claude plugin validate . --strict
```

## Layout

| Path | What |
| --- | --- |
| `.claude-plugin/` | Plugin and marketplace manifests |
| `workflows/review.js` | The review workflow: what fans out, what verifies, how the verdict is computed |
| `review/method.md` | The contract every reviewing agent reads |
| `rules/` | Built-in rule packs, one Markdown file per rule |
| `src/` | The `code-review` executable: scope of a diff, rules, settings, hooks, state |
| `bin/code-review` | Entry point, on the `PATH` of Claude's shell while the plugin is enabled |
| `hooks/hooks.json` | End-of-turn reminder and publish gate |
| `skills/` | What Claude reads to launch a review and to manage rules |
| `tests/` | `node:test` suites; `tests/support/` builds temporary repositories and runs the workflow with stand-in agents |
| `docs/` | The images of the readme and one full report from a real run. A test keeps the rule counts of the readme equal to the files in `rules/` |

## Proposing a rule

A built-in rule must hold in any repository of its language. A rule that encodes one team's taste
belongs in that team's `.code-review/rules/`, not here.

1. Open a "Rule proposal" issue first when the rule is debatable.
2. Add one file under `rules/<pack>/`, with `title`, `severity`, and `languages` or `paths` when it
   does not apply everywhere.
3. Write the three sections: `## Look for` (what a reviewer can check in a diff), `## Why` (what
   breaks), `## Example` (one bad, one good).
4. Choose the severity from the table in `review/method.md`. When unsure, take the lower one.
5. Run `bun run test`: a suite checks every rule file.

## Changing code

- **Tests first for behavior.** A change to the scope, the hooks, the settings or the workflow
  comes with a test that fails without it. Workflow logic is tested through
  `tests/support/workflow.mjs`, which runs the script with stand-in agents.
- **No runtime dependency.** The executable runs with Node.js alone. A development dependency needs
  a reason in the pull request.
- **Comments.** One line above an exported function, class or constant, saying what it is. None
  inside function bodies: when a passage needs one, extract a named function or constant. No
  history, no ticket references.
- **Documentation follows behavior.** A new setting is added to `src/config.mjs`,
  `schema/config.schema.json`, the README and the `rules` skill; a test compares the first two.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/), with a scope:
  `feat(workflow): add a lens for accessibility`, `fix(hooks): read the branch named by --head`.
  Scopes in use: `workflow`, `rules`, `hooks`, `engine`, `skills`, `plugin`, `repo`, `ci`, `deps`.
- One concern per pull request, branched from an up-to-date `main` and named `<type>/<description>`.
- Describe what changes for a user of the plugin, and how you checked it.
- User-visible changes get a line in `CHANGELOG.md` under "Unreleased".

## Releases

The version lives in `.claude-plugin/plugin.json` and `package.json`; a test keeps them equal.
Users only receive a change once the version is bumped. A release moves the "Unreleased" notes
under the new version in `CHANGELOG.md`, bumps both files, and tags the commit `vX.Y.Z`.

## Conduct and security

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report a vulnerability as
[`SECURITY.md`](SECURITY.md) describes, not in a public issue.
