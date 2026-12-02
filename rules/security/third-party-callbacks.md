---
title: A callback from a third party is authenticated before anything is written
severity: critical
tags: [security]
---

## Look for

- A webhook, a payment notification or an OAuth callback that does not verify a signature, or verifies it after a write.
- A failed verification that logs a warning and goes on.
- An event processed twice because nothing records that it was handled.
- A redirect or callback URL taken from the request without an allow-list.

## Why

The endpoint is public by nature: anyone who knows the URL can call it.

## Example

- Bad: `console.warn('bad signature'); continue;`.
- Good: The handler stops on an invalid signature, and an event identifier makes the processing idempotent.
