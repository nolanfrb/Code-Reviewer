---
title: The loop that runs every frame or every packet does not allocate or search
severity: warning
languages: [c, cpp]
tags: [performance]
---

## Look for

- A heap allocation, a container copy, a string built or a linear search inside code that runs per frame, per tick, per entity or per packet.
- An argument passed by value where a reference to a large object was meant.
- A lock held across input or output.

## Why

A cost invisible at ten entities sets the frame time at ten thousand.

## Example

- Bad: A `std::vector` created and filled inside the update of each entity.
- Good: The buffer is owned by the system and cleared, not reallocated.
