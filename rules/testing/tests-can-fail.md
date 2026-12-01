---
title: A test fails when the behavior it names breaks
severity: warning
tags: [tests]
---

## Look for

- Behavior added or changed with no test that would turn red if it broke.
- A test that re-implements the code it tests, so both are wrong together.
- A test with no assertion on the outcome, or one that passes whatever the code returns.
- Only the nominal case covered while the change is about an edge case.

## Why

A test that cannot fail gives the confidence of a test and the protection of none.

## Example

- Bad: `expect(result).toBeDefined()` after a computation.
- Good: The test asserts the value a user would see, and was watched failing on the old code.
