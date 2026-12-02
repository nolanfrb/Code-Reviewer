---
title: A branch that destroys state is triggered by a precise condition
severity: warning
tags: [correctness]
---

## Look for

- Sign-out, purge, reset, disconnect or delete triggered by any error of a kind, instead of the exact codes that prove the condition.
- A destructive default: when the condition cannot be read, the state should be kept.
- A destructive call whose own default behavior was not read (what `close()` does to pending work, what a cascade deletes).

## Why

Keeping state by mistake costs a retry. Destroying it by mistake costs the user their session or their data.

## Example

- Bad: `if (error) signOut()` in a network handler: a timeout logs the user out.
- Good: Only the status that proves the session is revoked signs the user out; everything else is retried.
