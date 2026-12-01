---
title: An inconsistency the diff touches is fixed or reported, never extended
severity: warning
tags: [design]
---

## Look for

- New code that follows a pattern of the file which breaks the repository's own conventions.
- "The file already did it that way" used as the reason.

## Why

Each extension of a wrong pattern raises the cost of removing it.

## Example

- Bad: A third hand-written SQL statement is added to a helper, while the repository keeps queries in repositories.
- Good: The change is written the conforming way, or the review names the inconsistency and what fixing it would cost.
