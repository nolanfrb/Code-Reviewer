---
title: A check is not switched off to make a change pass
severity: warning
tags: [process]
---

## Look for

- A lint, type or compiler check disabled in the diff: a disable comment, a suppression annotation, a loosened setting.
- A test skipped, deleted or weakened in the same change that breaks it.
- A hook or a pipeline step bypassed or removed.

## Why

The repository's tooling is its highest-ranked convention: silencing it hides exactly what it was set up to catch.

## Example

- Bad: `// eslint-disable-next-line` above the line the rule exists for, with no reason.
- Good: The code is changed to satisfy the check, or the suppression names the precise reason it does not apply.
