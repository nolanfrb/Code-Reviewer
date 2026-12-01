---
title: What a deletion takes with it is chosen, not inherited
severity: warning
paths: ["**/migrations/**", "**/migration/**", "**/*.sql"]
tags: [data]
---

## Look for

- A foreign key whose delete rule is the default or copied from a neighbor: cascade, restrict and set null are three different products.
- A cascade from reference data (a plan, a catalog entry) to a history that must outlive it (payments, audit).
- A deletion in code that leaves orphans in another store: files, cache, search index.

## Why

A cascade deletes silently and reads like the convention of the repository.

## Example

- Bad: Deleting an obsolete plan erases every payment that bought it.
- Good: The history restricts the deletion, and the code says what to do instead.
