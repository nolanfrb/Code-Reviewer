---
title: Every read and write is scoped to the actor
severity: critical
tags: [security]
---

## Look for

- An object fetched, changed or deleted by an identifier taken from the request, without checking it belongs to the caller.
- An actor identifier read from the body or the URL instead of the authenticated session.
- A facet of a resource (`/things/:id/members`) that does not apply the guard of the resource itself.
- "Not found" and "not yours" answered differently, which reveals what exists.

## Why

A missing ownership check reads like working code, and gives every user every other user's data.

## Example

- Bad: `repository.findById(params.id)` returned as is.
- Good: The lookup is scoped to the actor, and a foreign id gets the same answer as an unknown one.
