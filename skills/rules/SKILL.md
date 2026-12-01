---
name: rules
description: Use when the user wants to see, add, change, disable or reweigh the rules of the code review, or to set up or change the review settings of a repository (base branch, depth, gates, publish gate, end-of-turn reminder, report language).
argument-hint: "[list | add <id> | disable <id> | severity <id> <level> | init]"
---

# Review rules and settings

The request: $ARGUMENTS

Start by showing what is in force for the current repository:

```bash
code-review rules
```

Each line gives the severity, the source (`builtin`, `user` or `repository`) and the id of a rule.
After every change below, run it again and show the difference.

## Where rules come from

| Source | Location | Applies to |
| --- | --- | --- |
| `builtin` | `rules/` of this plugin | Every repository |
| `user` | `~/.claude/code-review/rules/` | Every repository of this user |
| `repository` | `.code-review/rules/` of the repository, plus the folders listed in `rules.extra` | That repository |

The id of a rule is its path below its folder, without `.md`: `.code-review/rules/api/no-raw-sql.md`
is `api/no-raw-sql`. A rule replaces any rule of the same id from a source above it in this table,
which is how a repository rewrites a built-in rule.

These rules are not the top of the ranking. During a review, the repository's own tooling and
written conventions (linter settings, contribution guide, agent instructions, rule folders) outrank
all of them: a rule that contradicts one of those is muted, and the report lists it.

## Add a rule

Create one Markdown file per rule. Ask the user where it belongs: the repository (shared with the
team, committed) or their personal folder.

```markdown
---

title: Queries live in repository classes
severity: warning
languages: [typescript]
paths: ["src/**"]
tags: [architecture]
---

## Look for

- A query builder or an ORM call outside a `*.repo.ts` file.

## Why

One sentence: what goes wrong when the rule is broken.

## Example

- Bad: `dataSource.query('SELECT ...')` in a service.
- Good: a method of the repository class, called by the service.
```

- `title` and `severity` (`critical`, `warning` or `info`) are required.
- `languages` and `paths` are optional and narrow the rule; without them it applies to every file.
- Write what a reviewer can check in a diff, with a concrete example. A rule that states a taste
  produces noise.

## Disable or reweigh a rule

Edit `.code-review/config.json` (repository) or `~/.claude/code-review/config.json` (user):

```json
{
  "rules": {
    "disable": ["core/naming", "languages/kotlin/*"],
    "severity": { "core/comments": "warning" }
  }
}
```

`disable` takes ids or globs. `severity` changes the declared severity of a rule.

## Settings

Every key is optional. The user's file is read first, then the repository's; lists add up, other
values are replaced.

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | `false` turns the hooks off for this repository |
| `base` | remote default branch | Ref a branch is compared with |
| `depth` | `"auto"` | `quick`, `standard`, `deep`, or `auto` (the size of the diff decides between quick and standard) |
| `auto` | `"run"` | End-of-turn reminder: `run` launches the review, `ask` asks the user first, `off` says nothing |
| `gate` | `"block"` | Publishing a feature branch without a review: `block` refuses, `ask` asks the user, `off` lets it through |
| `research` | `true` | Read the official documentation of what the change relies on |
| `model` | session model | Model of the reviewing agents, for instance `"sonnet"` |
| `reportLanguage` | `"en"` | Language of the text of the report |
| `gates` | `[]` | Commands the review runs and reports (lint, type check, tests) |
| `ignore` | `[]` | Globs of files left out of the review, on top of lockfiles and build output |
| `conventions` | `[]` | Extra files that state conventions of the repository |
| `rules.extra` | `[]` | Extra folders of repository rules |

To set a repository up (`init`), create `.code-review/config.json` with only the keys that differ
from the defaults. Read the repository's manifests to propose its real `gates` commands, and ask
before writing them: the review will run them.

## Check

```bash
code-review status
```

It shows the branch, its base, the review recorded for its HEAD and the settings files in use.
