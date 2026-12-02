---
title: A test double keeps the risky properties of the real dependency
severity: warning
tags: [tests]
---

## Look for

- A fake that never fails, never delays, never reorders and never returns partial data while the real one does.
- A frozen clock in a test about expiry, ordering or retries.
- A mocked internal class where the real one could be wired.
- A fake whose behavior was guessed instead of read from the dependency.

## Why

A double tamer than the dependency hides a whole class of bugs from the entire suite.

## Example

- Bad: An in-memory network that delivers every packet, in order, once.
- Good: The fake can drop, duplicate and reorder, and a test exercises each.
