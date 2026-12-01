---
title: The main thread never blocks, and a coroutine ends with its scope
severity: warning
languages: [kotlin]
tags: [performance, memory]
---

## Look for

- Disk or network access, heavy decoding or sorting on the main thread: a repository should be safe to call from it.
- `GlobalScope`, or a scope that outlives the screen or the component that started the work.
- `runBlocking` outside tests.
- A swallowed `CancellationException`.

## Why

Blocking the main thread freezes the interface, and a leaked coroutine keeps working for a screen that is gone.

## Example

- Bad: `GlobalScope.launch { repository.refresh() }` from a screen.
- Good: The work runs in the scope of the screen's state holder, on the dispatcher the repository chooses.
