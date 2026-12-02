---
title: A migration can be undone and was run both ways
severity: warning
paths: ["**/migrations/**", "**/migration/**", "**/*.sql"]
tags: [data]
---

## Look for

- A missing or empty way back.
- A way back that restores a state the constraints of the way forward reject.
- A migration edited by hand where the repository generates them, or the reverse.
- A migration that already ran somewhere being modified instead of followed by a new one.

## Why

The way back is needed on the day of an incident, which is the worst day to find out it never worked.

## Example

- Bad: `down()` drops a column that `up()` did not create.
- Good: Forward, back and forward again were run on a real database, and the review says so.
