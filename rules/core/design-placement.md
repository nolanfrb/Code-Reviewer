---
title: Code lives in the layer and the module that own it
severity: warning
tags: [design]
---

## Look for

- Logic added to a layer that should only route, display or store: a query in a controller, a business rule in a view, a guard in the caller instead of the callee.
- A dependency that points the wrong way: a low-level module importing a high-level one, a module reaching into another module's internals instead of what it exports.
- A new file or folder that does not follow the layout the neighboring code uses.

## Why

Misplaced code is found by nobody: the next change is made where the code should have been, and the two copies drift.

## Example

- Bad: An access check written in the route handler, while every other route relies on the service to check.
- Good: The check lives in the service, so every caller of the service gets it.
