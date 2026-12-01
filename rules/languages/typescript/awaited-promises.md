---
title: Every promise is awaited, returned or deliberately detached
severity: warning
languages: [typescript, javascript]
tags: [correctness]
---

## Look for

- A call that returns a promise and is neither awaited nor returned: its failure is lost and its order is undefined.
- `forEach` with an async callback.
- A `try` that returns a promise without awaiting it, so the `catch` never sees the rejection.
- `Promise.all` where one failure must not cancel the others.

## Why

A floating promise turns an error into silence, and a sequence into a race.

## Example

- Bad: `items.forEach(async (item) => { await save(item); });` followed by code that assumes the items are saved.
- Good: `await Promise.all(items.map(save))`, or a `for` loop when the order matters.
