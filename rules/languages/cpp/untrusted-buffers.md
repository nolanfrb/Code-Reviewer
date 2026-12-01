---
title: A size, an index or an identifier read from outside is bounded before use
severity: critical
languages: [c, cpp]
tags: [security, memory]
---

## Look for

- A length, an offset, an index or an identifier read from a packet or a file and used to read, copy, allocate or index before it is compared with what was actually received.
- A `reinterpret_cast` or a `memcpy` onto a structure without checking size and alignment.
- A truncated, oversized or unknown message that is not rejected.
- An allocation proportional to a value the sender controls.

## Why

The sender is not trusted: one malformed datagram must not crash or corrupt the process.

## Example

- Bad: `std::memcpy(out, buffer + header.offset, header.size)` right after decoding the header.
- Good: The message is rejected when `offset + size` exceeds the bytes received.
