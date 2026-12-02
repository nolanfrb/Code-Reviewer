---
title: One change, one concern
severity: info
tags: [process]
---

## Look for

- An intent that cannot be written in three sentences.
- A refactoring, a formatting pass or a dependency update mixed with a behavior change.

## Why

A reviewer cannot tell which line serves which purpose, and a revert takes everything with it.

## Example

- Bad: A bug fix delivered with the renaming of forty unrelated files.
- Good: Two changes, each reviewable on its own.
