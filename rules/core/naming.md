---
title: Names say what the thing is
severity: info
tags: [readability]
---

## Look for

- A name that describes a process or an implementation instead of the data or the role (`handleData`, `manager`, `helper`, `tmp`).
- An abbreviation a newcomer has to decode.
- A name that no longer matches what the code does after the change.
- A boolean whose name does not read as a yes/no question.

## Why

The name is the only documentation every reader sees.

## Example

- Bad: `processItems(list)` that removes expired sessions.
- Good: `removeExpiredSessions(sessions)`.
