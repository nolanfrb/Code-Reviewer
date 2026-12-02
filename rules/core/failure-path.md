---
title: Failures are handled, surfaced and recoverable
severity: warning
tags: [correctness]
---

## Look for

- A swallowed error: an empty `catch`, a log followed by `continue`, an ignored result or rejection.
- A failure with no recovery inside the session: "retried at next launch" only counts when the line that retries can be pointed at.
- An error translated into a generic one that loses what the caller needs to react.
- A partial write left behind when a later step fails.

## Why

What happens when it fails is where production incidents live, and it is the path nobody ran.

## Example

- Bad: `try { await register(token) } catch {}`: a failed registration leaves the device unreachable until reinstall.
- Good: The failure is logged, the pending registration is kept, and it is retried when the app returns to the foreground.
