---
title: No secret in the code, the logs or the responses
severity: critical
tags: [security]
---

## Look for

- A key, token, password or private URL written in the source, a test, a fixture or a committed configuration file.
- A secret echoed in a log line, an error message, an analytics event or an API response.
- A secret compared with `==` instead of a constant-time comparison.

## Why

A committed secret stays in the history after it is removed from the file.

## Example

- Bad: `const API_KEY = "sk_live_..."` in a service file.
- Good: The key is read from the environment and never logged.
