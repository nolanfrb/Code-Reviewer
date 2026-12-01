---
title: Every consumer of a changed symbol is updated
severity: warning
tags: [correctness]
---

## Look for

- A changed signature, return shape, column, constant or default whose callers are not all in the diff: search the repository for the symbol, not the feature name.
- A widened or renamed type that other routes, serializers or clients also serve.
- A removed or renamed file still referenced by a build file, a barrel or a configuration.

## Why

The diff shows what the author touched, not what they should have touched.

## Example

- Bad: A response type gains a field and one of the three routes that return it now leaks it to a public audience.
- Good: The three routes are listed in the review and each one's access rule is checked.
