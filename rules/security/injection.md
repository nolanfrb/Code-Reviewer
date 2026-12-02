---
title: Input never becomes code or a query
severity: critical
tags: [security]
---

## Look for

- User input concatenated into SQL, a shell command, a file path, a regular expression, HTML or a template.
- A raw query or a dynamic identifier (column, table, sort field) built from a request value without an allow-list.
- Deserialization of untrusted data into executable structures.

## Why

One concatenated string is enough to read or destroy the whole database.

## Example

- Bad: `whereRaw("name = '" + name + "'")`.
- Good: A bound parameter, and an allow-list for anything that cannot be bound.
