---
title: Data from outside is never force-unwrapped
severity: critical
languages: [swift]
tags: [crash]
---

## Look for

- `!`, `try!`, `as!`, `first!` or a direct subscript on a value that comes from the network, a file, user defaults or a deep link.
- A decoder that fails the whole payload for one missing optional field.
- An assumption about the server (case of an identifier, presence of a field, date format) that only one platform version was tested with.

## Why

A missing field should degrade one screen, not crash the application for every user at once.

## Example

- Bad: `URL(string: payload.avatar)!`.
- Good: The value is optional down to the view, which shows a placeholder.
