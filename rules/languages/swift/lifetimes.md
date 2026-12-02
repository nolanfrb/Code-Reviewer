---
title: Tasks, observers and players end with their owner
severity: warning
languages: [swift]
tags: [memory]
---

## Look for

- A closure, a task or an observer that captures `self` strongly and is stored by `self`.
- A task, a timer, a player or a notification observer started by a view or a model and never cancelled.
- A cache or a collection that grows with use and is never bounded.
- An entry animation or a load that depends on a lazily created view appearing.

## Why

A cycle is invisible until memory pressure kills the application on a real device.

## Example

- Bad: `timer = Timer.scheduledTimer(...) { self.tick() }` with no invalidation.
- Good: The timer is invalidated when its owner goes away, and the closure captures `self` weakly.
