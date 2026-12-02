---
title: A test leaves no state behind
severity: warning
tags: [tests]
---

## Look for

- A setup or teardown that changes shared state (a table of reference data, a configuration, a global, a file) and restores it from a literal instead of the source of truth.
- Tests that pass only in a given order, or only alone.
- Real time, random values or the network used without control.

## Why

Pollution between tests fails somewhere else, in a file nobody touched.

## Example

- Bad: A teardown that resets a setting to the value the author believed was the default.
- Good: The original value is captured in the setup and restored from it.
