---
title: Comments state what the code cannot
severity: info
tags: [readability]
---

## Look for

- A comment that paraphrases the next line, or narrates the steps of a function.
- A comment that tells history, a decision or a ticket: that belongs in the commit or the pull request.
- Commented-out code.
- A doc comment that asserts a behavior nobody verified.

## Why

A comment ages faster than the code beside it, and a wrong comment is believed.

## Example

- Bad: `// increment the counter` above `counter += 1`.
- Good: No comment, or the non-obvious constraint the code depends on.
