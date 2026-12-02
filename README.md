# Code Reviewer

A Claude Code plugin that reviews every finished feature before it leaves your machine. A
multi-agent workflow reads the branch the way an outside reviewer would: the repository's own
conventions come first, each area of the diff gets its own reviewer, every finding is challenged
by a skeptic before it is reported, and `git push` stays closed until the branch has a verdict.

It works in any git repository and any language. The rules are plain Markdown files that you add,
replace, reweigh or turn off, per repository or for all your repositories.

## What a review looks like

An illustrative excerpt of a report:

```text
# Code review — feat/invitation-links at 3f2a9c1 against origin/main

## Verdict

**GO-with-changes** — 0 Critical, 1 Warning, 2 Info

## Warning (1)

### Invitation read without checking the party is visible to the caller

- **Where**: `apps/api/src/invitation/invitation.service.ts:48`
- **Defect**: The invitation is loaded by its token alone.
- **Breakage**: A member blocked by the organizer opens the link and sees the address.
- **Fix**: Go through the shared visibility guard the party routes use.
- **Basis**: repository convention — .claude/rules/api/facets-share-the-resource-guard.md
```

A finding always carries a location, a breakage scenario and the source of the rule it rests on.
What could not be checked is listed under "Not verified" instead of being implied.

## Requirements

- Claude Code with workflows available (developed against 2.1.311).
- Node.js 22 or later and git on the `PATH`.
- The GitHub CLI is not required. When `gh pr create` is used, it is gated like `git push`.

## Install

Add this repository as a marketplace, then install the plugin for your user so that every
repository gets it:

```bash
claude plugin marketplace add nolanfrb/Code-Reviewer
```

```bash
claude plugin install code-reviewer@nolanfrb
```

The same two steps work inside a session with `/plugin marketplace add nolanfrb/Code-Reviewer`
and `/plugin install code-reviewer@nolanfrb`. To enable it for one repository only, install with
`--scope project`. Update with `claude plugin update code-reviewer@nolanfrb`.

## Use

| When | What happens |
| --- | --- |
| You type `/code-reviewer:review` | The review workflow runs on the current branch |
| A turn ends on committed, unreviewed feature work | Claude is reminded once per commit: if the feature is finished, it launches the review itself |
| Claude runs `git push` or `gh pr create` on a feature branch | Refused until the branch's HEAD has a recorded review that is not a `NO-GO` |
| You type `/code-reviewer:rules` | Lists the rules in force and helps add, disable or reweigh them |

The workflow takes optional arguments, in plain words or as values:

```text
/code-reviewer:review deep
/code-reviewer:review working
```

| Argument | Meaning |
| --- | --- |
| `repo` | Checkout or worktree to review. Defaults to the current directory |
| `base` | Ref to compare with. Defaults to the default branch of the remote |
| `depth` | `quick`, `standard` or `deep`. By default the size of the diff decides between quick and standard |
| `working` | Also review uncommitted changes. Such a review is never recorded |
| `spec` | Path of a specification the change must satisfy |

Only Claude's own commands are gated. A push typed in your terminal is never blocked.

## How a review runs

```text
Scope ──► Context ──────────────► Review ─────────► Verify ─────────► Record
diff,     conventions             one reviewer      a skeptic tries   verdict stored
areas,    impact graph + intent   per area,         to refute each    for the reviewed
rules     documented practices    line by line      finding           commit
          gates
```

1. **Scope.** A script, not an agent, reads the diff: changed files grouped by area, the rules that
   apply to each, and where the repository states its conventions. Lockfiles, build output and
   binary files are left out and counted.
2. **Context**, in parallel:
   - *Conventions* reads the repository's linter and formatter settings, contribution guide, agent
     instructions, rule folders and pipeline, and keeps what applies to this diff.
   - *Map* traces who calls or reads every changed symbol, finds forgotten callers and duplicates,
     and reconstructs the intent from the code alone.
   - *Research* reads the official documentation of what the change relies on, at the versions the
     repository really uses.
   - *Gates* runs the commands you configured and reports their exit codes.
3. **Review.** One reviewer per area reads every changed line. `deep` adds a security reviewer and
   a tests reviewer across the whole diff.
4. **Verify.** Each `Critical` and `Warning` goes to a skeptic whose job is to refute it: a missed
   guard, an unreachable path, pre-existing code, a preference dressed as a defect. A refuted
   finding is dropped and listed.
5. **Record.** The verdict is computed, never chosen: `NO-GO` with a `Critical`, `GO-with-changes`
   with a `Warning` or a failing gate, `GO` otherwise. It is stored for the reviewed commit, and a
   new commit needs a new review.

The reviewers are never told what the change is supposed to do. They derive it, which is what
makes a gap between intent and code visible. The full contract is in
[`review/method.md`](review/method.md).

| Depth | Agents | Use |
| --- | --- | --- |
| `quick` | scope, conventions, one reviewer, one skeptic per finding, record | A few files |
| `standard` | adds the impact graph, the research, up to four reviewers | The default for a feature |
| `deep` | up to six reviewers, two lens reviewers, two skeptics per finding | Authentication, payments, schema changes |

A review spends tokens in proportion to the diff and to the number of findings to verify.

## Whose rule wins

Every developer and every repository has its own practices, so the plugin's rules are the lowest
authority but one. A finding names the source it rests on, and a lower source never overrides a
higher one.

| Rank | Source | Weight |
| --- | --- | --- |
| 1 | Repository tooling: linter, formatter, compiler, commit-lint settings | Never contradicted. What a tool enforces is not reported again |
| 2 | Repository conventions: contribution guide, `CLAUDE.md`, `AGENTS.md`, rule folders, decision records | A violation is a `Warning` at least |
| 3 | Repository review rules: `.code-review/rules/` | Declared severity |
| 4 | Neighboring code that does the same thing | `Info`, `Warning` when a concept gets a second shape |
| 5 | Your personal rules: `~/.claude/code-review/rules/` | Declared severity |
| 6 | Built-in rules of this plugin | Declared severity |
| 7 | Practices read in official documentation during the review | `Info`, unless they document a failure the diff can reach |

A rule that contradicts a higher source is **muted**, and the report says which and why. Two
things sit outside the ranking: a defect with a concrete breakage scenario is ranked by its impact
whatever any style rule says, and a preference no source states is an `Info` prefixed with `Nit:`.

## Rules

List what is in force for the current repository:

```bash
code-review rules
```

A rule is one Markdown file. Its id is its path: `.code-review/rules/api/no-raw-sql.md` is
`api/no-raw-sql`.

```markdown
---
title: Queries live in repository classes
severity: warning
languages: [typescript]
paths: ["src/**"]
---

## Look for

- A query builder or an ORM call outside a `*.repo.ts` file.

## Why

A query written in a service is not found when the schema changes.

## Example

- Bad: `dataSource.query('SELECT ...')` in a service.
- Good: a method of the repository class, called by the service.
```

| To | Do |
| --- | --- |
| Add a rule for one repository | Create a file in `.code-review/rules/` and commit it |
| Add a rule for all your repositories | Create a file in `~/.claude/code-review/rules/` |
| Replace a built-in rule | Create a rule with the same id in one of those folders |
| Turn rules off | List their ids or globs under `rules.disable` in the settings |
| Change a severity | Set it under `rules.severity` in the settings |

The built-in packs live in [`rules/`](rules/): `core`, `security`, `testing`, `data`, and
`languages/` for TypeScript, C and C++, Swift and Kotlin. A language without a pack is still
reviewed with the other packs, the repository's conventions and the documentation research.

## Settings

Settings are optional. The user file `~/.claude/code-review/config.json` is read first, then
`.code-review/config.json` of the repository; lists add up, other values are replaced.

```json
{
  "$schema": "https://raw.githubusercontent.com/nolanfrb/Code-Reviewer/main/schema/config.schema.json",
  "depth": "auto",
  "auto": "run",
  "gate": "block",
  "reportLanguage": "en",
  "gates": ["npm run lint", "npm test"],
  "ignore": ["src/generated/**"],
  "rules": {
    "disable": ["core/naming"],
    "severity": { "core/comments": "warning" }
  }
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | `false` turns the hooks off for this repository |
| `base` | remote default branch | Ref a branch is compared with |
| `depth` | `"auto"` | `quick`, `standard`, `deep` or `auto` |
| `auto` | `"run"` | End-of-turn reminder: `run` launches the review, `ask` asks you first, `off` stays silent |
| `gate` | `"block"` | Publishing without a review: `block` refuses, `ask` asks you, `off` lets it through |
| `research` | `true` | Read the official documentation of what the change relies on |
| `model` | session model | Model of the reviewing agents, for instance `"sonnet"` |
| `reportLanguage` | `"en"` | Language of the text of the report |
| `gates` | `[]` | Commands the review runs from the repository root and reports |
| `ignore` | `[]` | Globs of files left out of the review |
| `conventions` | `[]` | Extra files that state conventions of the repository |
| `rules.extra` | `[]` | Extra folders of repository rules |

The commands under `gates` run with your Claude Code permission rules, like any other command.
Read [`SECURITY.md`](SECURITY.md) before reviewing a branch you did not write.

## Where the state lives

Reviews are stored in the git directory of the repository, under `code-review/`, shared by its
worktrees and never committed. Sessions that committed are remembered under
`~/.claude/code-review/sessions/` for fourteen days. Uninstalling the plugin leaves both; delete
them by hand.

## Development

```bash
bun install
```

```bash
bun run check
```

`bun run check` runs Biome and the tests. Bun installs the tooling and runs the scripts; the tests
run on Node.js, like the plugin. They need git and no network: they build temporary
repositories, and they run the workflow against stand-in agents. See
[`CONTRIBUTING.md`](CONTRIBUTING.md) for how to propose a rule or a change.

## License

[MIT](LICENSE)
