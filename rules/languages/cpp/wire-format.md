---
title: The wire format is explicit
severity: warning
languages: [c, cpp]
tags: [protocol]
---

## Look for

- A structure sent or stored as its bytes: its padding, its field sizes and its byte order belong to the compiler and the machine.
- `sizeof` of a structure used as the size of a message.
- Integer types without a fixed width in a format two machines share.
- A format change with no version, while older peers or files exist.

## Why

Two builds of the same code can disagree on the layout of the same structure.

## Example

- Bad: `send(socket, &state, sizeof(state))`.
- Good: Each field is written with a fixed width and a defined byte order.
