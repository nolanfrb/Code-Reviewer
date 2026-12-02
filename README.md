<p align="center">
  <img src="docs/assets/banner.svg" alt="Code Reviewer: every finished feature gets a review before it leaves your machine" width="100%">
</p>

<p align="center">
  <a href="https://github.com/nolanfrb/Code-Reviewer/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/nolanfrb/Code-Reviewer/ci.yml?branch=main&style=for-the-badge&logo=github&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3fb950?style=for-the-badge" alt="License: MIT"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Claude%20Code-plugin-a371f7?style=for-the-badge" alt="Claude Code plugin"></a>
  <a href="rules/"><img src="https://img.shields.io/badge/built--in%20rules-43-58a6ff?style=for-the-badge" alt="43 built-in rules"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/runtime%20dependencies-0-39c5cf?style=for-the-badge" alt="No runtime dependency"></a>
</p>

<p align="center">
  <b>A Claude Code plugin that reviews every finished feature the way an outside reviewer would.</b><br>
  Your repository's conventions come first, every finding is challenged before it is reported,<br>
  and <code>git push</code> stays closed until the branch has a verdict.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#see-it-on-a-real-diff">Example</a> ·
  <a href="#how-a-review-runs">How it works</a> ·
  <a href="#whose-rule-wins">Whose rule wins</a> ·
  <a href="#rules">Rules</a> ·
  <a href="#settings">Settings</a> ·
  <a href="#questions">Questions</a>
</p>

<p align="center">
  <img src="docs/assets/demo-review.svg" alt="A review of the branch feat/user-search: five phases complete, verdict NO-GO with 1 Critical, 6 Warning and 2 Info, each finding with its location and the source of the rule it rests on" width="100%">
</p>

<p align="center">
  <em>Drawn from a real run on a throwaway repository: one new route, with a planted SQL injection.<br>
  The report itself is Markdown. <a href="docs/examples/user-search-review.md">Read all of it</a>.</em>
</p>

## Quick start

You need Claude Code with workflows (developed against 2.1.311), Node.js 22 or later, and git.

```bash
claude plugin marketplace add nolanfrb/Code-Reviewer
```

```bash
claude plugin install code-reviewer@nolanfrb
```

Then, in any git repository, on a branch with commits:

```text
/code-reviewer:review
```

That is all. From then on:

| When | What happens |
| --- | --- |
| You type `/code-reviewer:review` | The review workflow runs on the current branch |
| A turn ends on committed, unreviewed feature work | Claude is reminded once per commit: if the feature is finished, it launches the review itself |
| Claude runs `git push` or `gh pr create` on a feature branch | Refused until the branch's HEAD has a recorded review that is not a `NO-GO` |
| You type `/code-reviewer:rules` | Lists the rules in force and helps add, disable or reweigh them |

> [!NOTE]
> Only Claude's own commands are gated. A push you type in your terminal is never blocked.

The same two install steps work inside a session, with `/plugin marketplace add nolanfrb/Code-Reviewer`
and `/plugin install code-reviewer@nolanfrb`. To enable the plugin for one repository only, install
with `--scope project`. Update with `claude plugin update code-reviewer@nolanfrb`.

## Why this reviewer

| What it does | How |
| --- | --- |
| **Your rules outrank ours** | The linter settings, the contribution guide and the rule folders of your repository are read first. A built-in rule that contradicts them is muted, and the report says which and why |
| **Every finding is challenged** | Each `Critical` and `Warning` goes to a skeptic whose only job is to refute it. What is refuted is dropped, and listed |
| **Nothing is implied** | A finding carries a location, a breakage scenario and the source of the rule it rests on. What could not be checked is listed under "Not verified" |
| **The reviewers are not told the intent** | They derive what the change does from the code alone, which is what makes a gap between intent and code visible |
| **It reads the documentation** | The official pages of what the change relies on, at the versions your repository really uses |
| **Rules are Markdown files** | One file per rule. Add, replace, reweigh or turn off any of them, per repository or for all your repositories |
| **The verdict is computed, not chosen** | `NO-GO`, `GO-with-changes` or `GO` follows from the findings that survive, and is stored for the reviewed commit |

## See it on a real diff

A small Express and PostgreSQL service, whose `CONTRIBUTING.md` holds three lines:

```markdown
- Database access goes through the `query` helper of `src/db.js`, always with bound parameters. SQL is never built by concatenating a value.
- A route never returns a whole row: it lists the columns it selects.
- Every route has a test in `tests/`.
```

A branch adds one route:

```diff
 const express = require('express');
-const { query } = require('./db');
+const { pool, query } = require('./db');

@@ app.get('/products/:id', async (request, response) => {
   return response.json(result.rows[0]);
 });

+app.get('/users/search', async (request, response) => {
+  const name = request.query.name;
+  const result = await pool.query("SELECT * FROM users WHERE name LIKE '%" + name + "%' LIMIT " + request.query.limit);
+  return response.json(result.rows);
+});
+
 module.exports = { app };
```

The review answers **NO-GO**, with 1 `Critical`, 6 `Warning` and 2 `Info`. The `Critical`, as the
report prints it:

> ### SQL injection through `name` and `limit` in GET /users/search
>
> - **Where**: `src/server.js:14`
> - **Defect**: Both `request.query.name` and `request.query.limit` are concatenated into the SQL text sent with `pool.query`, with no bound parameter, no validator and no middleware in front of the route (src/server.js:4-16) […]
> - **Breakage**: An anonymous caller sends `GET /users/search?name=%25'%20OR%201%3D1%20--&limit=1`. The text built (computed in this run with the same concatenation) is `SELECT * FROM users WHERE name LIKE '%%' OR 1=1 --%' LIMIT 1`: the LIMIT is commented out and every row of `users` comes back. […]
> - **Fix**: Call the existing helper with placeholders, as the neighbor route does at src/server.js:7 […]
> - **Basis**: defect

And one of the warnings, which rests on the repository's own rule rather than on the plugin's:

> ### The route returns whole `users` rows (`SELECT *`)
>
> - **Where**: `src/server.js:14`
> - **Defect**: The query selects `*` and line 15 serializes `result.rows` as is, while CONTRIBUTING.md:4 says "A route never returns a whole row: it lists the columns it selects"; the neighbor route lists `id, name, price` (src/server.js:7).
> - **Breakage**: Any caller of `GET /users/search?name=a&limit=10` receives every column the `users` table holds, and any column added to that table later (an email, a password hash, an internal flag) is published by this route without a code change. […]
> - **Fix**: Select a named list of columns that a search result is allowed to show (for example `id, name`) and return only those.
> - **Basis**: repository convention — CONTRIBUTING.md:4

The quotes are cut where `[…]` shows. [The whole report](docs/examples/user-search-review.md) also
holds the five other warnings, the impact graph, the thirteen documented practices it weighed with
their sources, and the twelve things it says it could not verify.

> [!IMPORTANT]
> That run took 14 agents, 4 min 37 and about 2.9 million agent tokens, for an eight-line diff, with
> the depth forced to `standard`. By default a diff that small is reviewed at `quick` depth, with far
> fewer agents; that cost was not measured. Set `"model"` in the [settings](#settings) to run the
> reviewers on a cheaper model.

## How a review runs

<p align="center">
  <img src="docs/assets/pipeline.svg" alt="Five phases: Scope, Context, Review, Verify, Record. The verdict is NO-GO when a Critical survives, GO-with-changes with a Warning or a failing gate, GO otherwise" width="100%">
</p>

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
5. **Record.** The verdict is computed, never chosen. It is stored for the reviewed commit, and a
   new commit needs a new review.

The full contract every reviewing agent reads is in [`review/method.md`](review/method.md).

### Severities and verdict

| Severity | Means | For instance |
| --- | --- | --- |
| 🔴 **Critical** | Vulnerability, data loss, crash, undefined behavior, state corruption | Injection, access to another user's data, a hard-coded secret |
| 🟠 **Warning** | Bug, performance regression, structural anti-pattern, violation of a repository convention | Off-by-one, one query per row, a test that cannot fail |
| 🔵 **Info** | Style, readability, minor suggestion | An improvable name, a superfluous comment |

| Verdict | When |
| --- | --- |
| 🔴 `NO-GO` | A `Critical` survives verification. Publishing stays refused |
| 🟡 `GO-with-changes` | A `Warning` survives, or a gate fails |
| 🟢 `GO` | Otherwise |

### Depth

| Depth | Agents | Use |
| --- | --- | --- |
| `quick` | scope, conventions, one reviewer, one skeptic per finding, record | A few files |
| `standard` | adds the impact graph, the research, up to four reviewers | The default for a feature |
| `deep` | up to six reviewers, two lens reviewers, two skeptics per finding | Authentication, payments, schema changes |

By default the size of the diff decides between `quick` and `standard`. The workflow takes optional
arguments, in plain words or as values:

```text
/code-reviewer:review deep
/code-reviewer:review working
```

| Argument | Meaning |
| --- | --- |
| `repo` | Checkout or worktree to review. Defaults to the current directory |
| `base` | Ref to compare with. Defaults to the default branch of the remote |
| `depth` | `quick`, `standard` or `deep` |
| `working` | Also review uncommitted changes. Such a review is never recorded |
| `spec` | Path of a specification the change must satisfy |

## Whose rule wins

Every developer and every repository has its own practices, so the plugin's rules are the lowest
authority but one. A finding names the source it rests on, and a lower source never overrides a
higher one.

| Rank | Source | Weight |
| :-: | --- | --- |
| **1** | Repository tooling: linter, formatter, compiler, commit-lint settings | Never contradicted. What a tool enforces is not reported again |
| **2** | Repository conventions: contribution guide, `CLAUDE.md`, `AGENTS.md`, rule folders, decision records | A violation is a `Warning` at least |
| **3** | Repository review rules: `.code-review/rules/` | Declared severity |
| **4** | Neighboring code that does the same thing | `Info`, `Warning` when a concept gets a second shape |
| **5** | Your personal rules: `~/.claude/code-review/rules/` | Declared severity |
| **6** | Built-in rules of this plugin | Declared severity |
| **7** | Practices read in official documentation during the review | `Info`, unless they document a failure the diff can reach |

A rule that contradicts a higher source is **muted**, and the report says which and why. Say your
formatter is set to double quotes and one of your personal rules asks for single quotes: the
formatter is rank 1, so the rule is muted for that repository and no finding comes out of it.

> [!TIP]
> Two things sit outside the ranking. A defect with a concrete breakage scenario is ranked by its
> impact, whatever any style rule says. A preference no source states is an `Info` prefixed with
> `Nit:`.

## Rules

43 rules are built in, one Markdown file each, in [`rules/`](rules/):

| Pack | Rules | Applies to |
| --- | :-: | --- |
| [`core`](rules/core) | 17 | Every change: design, behavior, failure paths, reuse, cost, naming |
| [`security`](rules/security) | 7 | Every change: authorization, injection, secrets, validation, exposure |
| [`testing`](rules/testing) | 4 | Every change: tests that can fail, honest assertions, faithful doubles |
| [`data`](rules/data) | 3 | Migrations and SQL files |
| [`languages/typescript`](rules/languages/typescript) | 2 | TypeScript files |
| [`languages/cpp`](rules/languages/cpp) | 4 | C and C++ files |
| [`languages/swift`](rules/languages/swift) | 3 | Swift files |
| [`languages/kotlin`](rules/languages/kotlin) | 3 | Kotlin files |

A language without a pack is still reviewed, with the other packs, the repository's conventions and
the documentation research.

### Write your own

A rule is one file. Its id is its path: `.code-review/rules/api/no-raw-sql.md` is `api/no-raw-sql`.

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

List what is in force for the current repository:

```bash
code-review rules
```

## The gate

When Claude tries to publish a feature branch that has no review, the command is refused before git
starts, and Claude is told what to do instead:

```text
No code review is recorded for feat/user-search at 5638ff3 in /path/to/shop. To review it, run the
"code-reviewer:review" workflow on it […], relay its report to the user, then retry.
```

After a `NO-GO`, the answer changes:

```text
The last review of feat/user-search at 5638ff3 in /path/to/shop is NO-GO. Fix its Critical findings,
commit, and run the review again before publishing.
```

A review belongs to one commit: fix, commit, and the branch needs a new one. The base branch, by
default the default branch of the remote, is never gated. Set `"gate": "ask"` to be asked instead of refused, or `"gate": "off"` to let
everything through.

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

> [!WARNING]
> The commands under `gates` run with your Claude Code permission rules, like any other command, and
> a repository can set them in its own `.code-review/config.json`. Read [`SECURITY.md`](SECURITY.md)
> before reviewing a branch you did not write.

## Questions

<details>
<summary><b>Does it block the pushes I type myself?</b></summary>

No. The gate is a Claude Code hook: it sees the commands Claude runs, not your terminal.
</details>

<details>
<summary><b>Does it replace my linter or my tests?</b></summary>

No. Tooling is the highest authority: what a linter, a formatter or a compiler already enforces is
not reported again. List your lint and test commands under `gates` and the review runs them and
reports their exit codes; a failing gate makes the verdict `GO-with-changes` at best.
</details>

<details>
<summary><b>Which languages does it review?</b></summary>

Any. The `core`, `security` and `testing` packs apply to every change, and the conventions and
documentation steps do not depend on the language. TypeScript, C and C++, Swift and Kotlin have an
extra pack each.
</details>

<details>
<summary><b>What does a review cost?</b></summary>

Tokens, in proportion to the diff and to the number of findings to verify. The one measured run is
the example above: about 2.9 million agent tokens at `standard` depth. `quick` depth and a cheaper
`model` both lower it; neither was measured.
</details>

<details>
<summary><b>Can it review work I have not committed?</b></summary>

Yes, with `/code-reviewer:review working`. Such a review is never recorded, so it does not open the
gate: the verdict that counts is the one of a commit.
</details>

<details>
<summary><b>Where does it keep its state?</b></summary>

Reviews are stored in the git directory of the repository, under `code-review/`, shared by its
worktrees and never committed. Sessions that committed are remembered under
`~/.claude/code-review/sessions/` for fourteen days. Uninstalling the plugin leaves both; delete
them by hand.
</details>

<details>
<summary><b>How do I turn it off for one repository?</b></summary>

Put `{ "enabled": false }` in its `.code-review/config.json`. The hooks stay silent there, and
`/code-reviewer:review` still works when you ask for it.
</details>

## Development

```bash
bun install
```

```bash
bun run check
```

`bun run check` runs Biome and the tests. Bun installs the tooling and runs the scripts; the tests
run on Node.js, like the plugin. They need git and no network: they build temporary
repositories, and they run the workflow against stand-in agents.

## Contributing

A rule that holds in any repository of its language, a fix, a clearer report: all welcome. Start
with [`CONTRIBUTING.md`](CONTRIBUTING.md), which says how to propose a rule and what a change needs
before it is merged. Report a vulnerability as [`SECURITY.md`](SECURITY.md) describes.

## License

[MIT](LICENSE)
