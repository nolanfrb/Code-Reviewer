---
title: An assertion states the intended fact, not the observed output
severity: warning
tags: [tests]
---

## Look for

- An expected value copied from what the code printed, including a wrong one: the test now locks the defect in.
- An assertion on an internal shape (a key prefix, a call count, a private structure) instead of a fact a user can observe.
- A symmetric assertion that stays green whichever way the code regresses.
- An assertion on a path that can never carry the tested value.

## Why

These tests pass on the day they are written and defend the bug afterwards.

## Example

- Bad: `expect(total).toBe(107.99999)` pasted from the console.
- Good: `expect(total).toBe(108)`, computed from the inputs by hand.
