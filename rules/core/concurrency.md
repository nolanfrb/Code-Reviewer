---
title: Shared state is protected or handed over
severity: warning
tags: [correctness]
---

## Look for

- A read-then-write that two requests, threads or tasks can interleave: a counter, a balance, a uniqueness check done in the application.
- Data shared between threads or tasks without a lock, an actor, a queue or an atomic.
- An invariant kept by application discipline while the database could hold it (a unique index, a constraint).

## Why

A race does not show in review by reading one path; it shows when two paths are read together.

## Example

- Bad: `if (!(await exists(email))) await insert(email)`: two sign-ups with the same email both pass the check.
- Good: A unique index holds the rule and the violation is translated into the expected error.
