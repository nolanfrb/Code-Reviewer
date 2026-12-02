---
title: A concept keeps one shape
severity: warning
tags: [design]
---

## Look for

- A helper, a type, a route, a payload shape or a component the diff adds while an equivalent exists: search before concluding it is new.
- A second name for the same thing (`isFollowing` here, `following` there).
- A copy of a check or a guard instead of a call to the shared one.

## Why

Two correct shapes of one concept are still a defect: every consumer must now know both, and they drift.

## Example

- Bad: A new `formatUserName()` in the feature folder while `displayNameOf()` exists in the shared module.
- Good: The existing helper is used, or extended when it lacks a case.
