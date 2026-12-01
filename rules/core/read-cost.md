---
title: The cost of a read path is counted as a function of N
severity: warning
tags: [performance]
---

## Look for

- A query, a network call or an `await` inside a loop or a `map`.
- An entity read again by id while a join or a previous step already holds it.
- Two paths that serve the same data at very different costs.
- An unbounded list: no limit, no pagination, no cap on what a caller can request.

## Why

One request per row passes every test with three rows and fails in production with three thousand.

## Example

- Bad: `await Promise.all(rows.map((row) => users.findById(row.authorId)))`.
- Good: The author ids are collected and resolved in one grouped call.
