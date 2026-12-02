---
title: Every unauthenticated entry point is deliberate
severity: warning
tags: [security]
---

## Look for

- A route, an RPC method, a listener or a file path opened without authentication by the change.
- A debug, test or administration entry point reachable in production.
- A missing rate limit on an endpoint that sends messages, creates accounts or costs money.

## Why

A public endpoint added by accident is found by a scanner before it is found by a reviewer.

## Example

- Bad: A decorator that disables authentication, copied with the route it came from.
- Good: The route is authenticated, or the review states why it must be public.
