---
title: Behavior holds on empty, boundary and repeated inputs
severity: warning
tags: [correctness]
---

## Look for

- For every value the change reads: what happens when it is null, empty, zero, negative, very large, very long, duplicated, or already present.
- For every range: both bounds and one step past each. A bounded contract usually breaks on the empty case, not on the nominal one.
- For every sequence of steps: what the second run does when the first stopped halfway.
- Dates and text: time zones, daylight saving, unicode, case.

## Why

The nominal case is the one the author tried. Incidents come from the others.

## Example

- Bad: `items[items.length - 1].id` on a list that an empty search returns.
- Good: The empty list is handled before the access, and a test covers it.
