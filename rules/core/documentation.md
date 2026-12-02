---
title: Documentation follows behavior
severity: info
tags: [documentation]
---

## Look for

- A changed behavior, command, setting, route or build step whose README, API description or changelog still describes the old one.
- A new setting or environment variable missing from the example or template files that list them.
- Documentation that promises more than the code does.

## Why

A reader trusts the documentation first, and finds out it was wrong last.

## Example

- Bad: A new required environment variable that no example file mentions: the next deployment does not start.
- Good: The variable is added to the example file and to the setup section.
