---
title: A schema change does not destroy data by accident
severity: critical
paths: ["**/migrations/**", "**/migration/**", "**/*.sql"]
tags: [data]
---

## Look for

- A dropped table or column, or a rename the tool expresses as drop and create.
- A type change that truncates or fails on existing rows.
- A `NOT NULL` column added to a populated table without a default or a backfill.
- A constraint added without checking the rows that already violate it.

## Why

The schema tool reports success; the rows are gone or the deployment stops halfway.

## Example

- Bad: A renamed entity makes the generator emit `DROP TABLE` followed by `CREATE TABLE`.
- Good: The table keeps its name, or the data is moved in a step the review can read.
