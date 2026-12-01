---
title: Everything that crosses a trust boundary is validated and bounded
severity: warning
tags: [security]
---

## Look for

- A request body, query, header, file or message read without the validation layer the repository uses.
- Missing bounds: string length, list size, page size, number range, file size and type.
- A value a client controls that drives how much the server allocates, loops or fetches.

## Why

Unvalidated input is where injection, crashes and denial of service start.

## Example

- Bad: `limit` taken from the query string and passed to the database as is.
- Good: `limit` validated as an integer between 1 and a named maximum.
