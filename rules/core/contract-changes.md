---
title: A change to a published contract is additive
severity: warning
tags: [compatibility]
---

## Look for

- A field, a route, an event, a message or a column removed or renamed while released clients, other services or stored data still use it.
- A changed meaning under an unchanged name: a unit, a default, a nullability, an ordering.
- A payload that leaves out what the server holds, so that each client has to rebuild it.

## Why

Clients that are already installed cannot be redeployed with the server.

## Example

- Bad: `organizerId` is replaced by `organizer` in a response that the released mobile app decodes.
- Good: `organizer` is added, `organizerId` stays served and is marked deprecated.
