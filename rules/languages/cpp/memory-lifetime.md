---
title: Nothing outlives its owner
severity: critical
languages: [c, cpp]
tags: [memory]
---

## Look for

- A pointer, a reference, a view or an iterator kept after the object or the container it points into is destroyed, moved or resized.
- A reference to a local returned or captured by a lambda that runs later.
- Manual `new`/`delete` or `malloc`/`free` where an owning type exists.
- A read of an uninitialized value, a signed overflow, a shift past the width: undefined behavior is not a wrong result, it is no guarantee at all.

## Why

These bugs pass the tests on the author's machine and crash on another compiler or another run.

## Example

- Bad: A reference to an element of a `std::vector` held across a `push_back`.
- Good: The index is kept, or the element is copied, and the sanitizers run in the test preset.
