---
title: A literal with a meaning has a name
severity: info
tags: [readability]
---

## Look for

- A number, a string, a URL, a duration or a status written inline where its meaning is not obvious.
- The same literal repeated in several places.
- A value copied from another constant instead of derived from it.

## Why

An unnamed value cannot be searched for, and its copies change one at a time.

## Example

- Bad: `if (retries > 3)` and, elsewhere, `setTimeout(retry, 5000)`.
- Good: `MAXIMUM_RETRIES` and `RETRY_DELAY_MILLISECONDS`, defined once.
