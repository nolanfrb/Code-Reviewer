# Built-in rules

One Markdown file per rule. The id of a rule is its path below this folder, without the extension:
`security/injection.md` is `security/injection`.

| Pack | Applies to |
| --- | --- |
| `core/` | Every change: design, behavior, failure paths, reuse, cost, naming |
| `security/` | Every change: authorization, injection, secrets, validation, exposure |
| `testing/` | Every change: tests that can fail, honest assertions, faithful doubles |
| `data/` | Migrations and SQL files |
| `languages/<language>/` | Files of that language only |

A rule file starts with a frontmatter block, then three sections:

```markdown
---
title: One line that states the rule
severity: warning
languages: [typescript]
paths: ["src/**"]
tags: [design]
---

## Look for

- What a reviewer can check in a diff.

## Why

What goes wrong when the rule is broken.

## Example

- Bad: code that breaks it.
- Good: the same code fixed.
```

`title` and `severity` (`critical`, `warning` or `info`) are required. `languages` and `paths`
narrow the rule; without them it applies to every file.

These rules rank below a repository's own tooling, conventions and rules: see "Whose rule wins" in
the [README](../README.md). To change a rule for one repository, do not edit this folder: add a
rule of the same id to `.code-review/rules/`, or use the settings.
