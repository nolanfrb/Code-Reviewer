---
title: A type tells the truth
severity: warning
languages: [typescript]
tags: [types]
---

## Look for

- `any`, `as unknown as X`, a non-null `!` or a type assertion on data that comes from outside the program.
- A suppression comment that hides a type error.
- A wide type (`string`, `number`, `object`) where the set of values is finite and already named.
- An optional field that is always present, or a required one that is not.

## Why

A type that lies is worse than no type: the compiler now vouches for the bug.

## Example

- Bad: `const user = (await response.json()) as User`.
- Good: The payload is parsed by the validation layer, and the type comes from the schema.
