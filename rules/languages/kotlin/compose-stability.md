---
title: A composable does no work and reads stable state
severity: warning
languages: [kotlin]
tags: [performance]
---

## Look for

- Computation, allocation or input and output during composition instead of in the state holder or a remembered value.
- A lazy list without stable keys.
- Unstable parameters (a mutable collection, a lambda rebuilt each time) that recompose a whole subtree.
- A side effect outside an effect handler.

## Why

Composition runs far more often than the author expects, and its cost is paid on every frame of a scroll.

## Example

- Bad: `items.sortedBy { it.date }` inside the composable.
- Good: The sorted list is part of the state the composable receives.
