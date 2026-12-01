---
title: The main actor never waits
severity: warning
languages: [swift]
tags: [performance]
---

## Look for

- File or network access, a system call that can block, heavy decoding or sorting on the main actor.
- Work done in a view body, or in a property the body reads at every evaluation.
- An isolation escape (`@unchecked Sendable`, `nonisolated(unsafe)`) added to silence the compiler.

## Why

A blocked main actor is a frozen interface, and a silenced isolation warning is a data race kept for later.

## Example

- Bad: An image decoded at full size inside `body`.
- Good: The image is decoded off the main actor at the size it is displayed.
