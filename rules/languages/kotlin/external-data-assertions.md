---
title: Data from outside is never asserted non-null
severity: critical
languages: [kotlin]
tags: [crash]
---

## Look for

- `!!`, `first()`, `single()`, an unchecked cast or a direct index on a value that comes from the network, a file, preferences or an intent.
- A deserializer that rejects the whole payload for one missing optional field.
- A platform type from Java treated as non-null without a check.

## Why

A missing field should degrade one screen, not crash the application for every user at once.

## Example

- Bad: `response.items.first().author!!.name`.
- Good: The absent author is a state the screen knows how to show.
