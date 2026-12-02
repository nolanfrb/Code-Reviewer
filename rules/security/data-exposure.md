---
title: A response or a log shows only what its audience may see
severity: critical
tags: [security, privacy]
---

## Look for

- A response that serializes a whole entity: password hash, token, email, exact location, internal flags.
- Personal data written to logs, error reports or analytics.
- One list served to two audiences with different rights, told apart by optional fields.
- A sub-resource with its own access rule inlined in another resource's payload.

## Why

A field added to a shared type is served by every route that returns it.

## Example

- Bad: `return user` from a public profile route.
- Good: An explicit projection of the fields that audience is allowed to see.
