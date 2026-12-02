---
title: Code answers a present need
severity: warning
tags: [design]
---

## Look for

- An abstraction with a single implementation and no second one in sight: an interface, a factory, a plugin point, a generic parameter.
- A setting, a flag or an option nothing sets.
- A hand-made mechanism (retry, queue, cache, timer, parser) that the framework or the standard library already provides.
- Code for a case no real use produces.

## Why

Speculative code is paid for at every read and every change, and the future it prepares for rarely comes in that shape.

## Example

- Bad: A `NotificationStrategy` interface, a registry and a factory to send one kind of email.
- Good: One function that sends the email.
