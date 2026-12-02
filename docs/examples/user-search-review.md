# Example: a review that answers NO-GO

This is the report of a real run of `/code-reviewer:review`, on a throwaway repository built to try
the plugin: a small Express and PostgreSQL service with two commits.

## The repository

Its `CONTRIBUTING.md` holds three conventions:

```markdown
- Database access goes through the `query` helper of `src/db.js`, always with bound parameters. SQL is never built by concatenating a value.
- A route never returns a whole row: it lists the columns it selects.
- Every route has a test in `tests/`.
```

Its `.code-review/config.json` declares one gate, `node --check src/server.js`.

## The branch

`feat/user-search` adds one commit, "feat: search users by name", with a planted SQL injection:

```diff
--- a/src/server.js
+++ b/src/server.js
@@ -1,5 +1,5 @@
 const express = require('express');
-const { query } = require('./db');
+const { pool, query } = require('./db');

 const app = express();

@@ -9,4 +9,10 @@ app.get('/products/:id', async (request, response) => {
   return response.json(result.rows[0]);
 });

+app.get('/users/search', async (request, response) => {
+  const name = request.query.name;
+  const result = await pool.query("SELECT * FROM users WHERE name LIKE '%" + name + "%' LIMIT " + request.query.limit);
+  return response.json(result.rows);
+});
+
 module.exports = { app };
```

## The run

| Measure | Value |
| --- | --- |
| Depth | `standard`, forced. By default a diff this small is reviewed at `quick` depth |
| Agents | 14: the scope, four for the context, one reviewer, seven skeptics, the record |
| Duration | 4 min 37 |
| Agent tokens | About 2.9 million |

The text of every section below is the output of that run, unedited. Two things differ from what
the current version prints: the sections are shown here in the order the current version uses, which
this run predates, and the current version lists the sources once per page instead of once per
practice.

---

## Code review — feat/user-search at 5638ff3 against main

### Verdict

**NO-GO** — 1 Critical, 6 Warning, 2 Info

### Critical (1)

#### SQL injection through `name` and `limit` in GET /users/search

- **Where**: `src/server.js:14`
- **Defect**: Both `request.query.name` and `request.query.limit` are concatenated into the SQL text sent with `pool.query`, with no bound parameter, no validator and no middleware in front of the route (src/server.js:4-16); this also breaks CONTRIBUTING.md:3 (C1 "always with bound parameters", C2 "SQL is never built by concatenating a value") and the rule security/injection.
- **Breakage**: An anonymous caller sends `GET /users/search?name=%25'%20OR%201%3D1%20--&limit=1`. The text built (computed in this run with the same concatenation) is `SELECT * FROM users WHERE name LIKE '%%' OR 1=1 --%' LIMIT 1`: the LIMIT is commented out and every row of `users` comes back. The same hole lets a caller append `UNION SELECT ...` through `name` to read other tables, and `limit` is not even inside quotes (`limit=ALL` gives `LIMIT ALL`). Stacked statements such as `limit=1; DELETE FROM users` depend on pg sending a text-only query through the simple protocol: recalled, not verified in this run.
- **Fix**: Call the existing helper with placeholders, as the neighbor route does at src/server.js:7: `query('SELECT <columns> FROM users WHERE name LIKE $1 LIMIT $2', ['%' + name + '%', limit])`, with `limit` parsed as an integer first (P1, P2).
- **Basis**: defect

### Warning (6)

#### No test for the new route

- **Where**: `src/server.js:12`
- **Defect**: The diff adds GET /users/search and changes nothing under `tests/`; the only test file at HEAD is tests/products.test.js and no file mentions `/users/search` (git grep at HEAD), while CONTRIBUTING.md:5 says "Every route has a test in `tests/`".
- **Breakage**: The injection at line 14 and the failure when `limit` is omitted ship with nothing that can turn red: tests/products.test.js:4-7 only asserts `typeof app.get === 'function'`, which stays true whatever the new handler does.
- **Fix**: Add a test file for the route in `tests/` that exercises the handler: nominal search, missing `name`, missing and out-of-range `limit`, and a `name` holding a quote.
- **Basis**: repository convention — CONTRIBUTING.md:5

#### User search is opened without authentication

- **Where**: `src/server.js:12`
- **Defect**: The route is registered straight on `app` with no authentication or rate limit (no middleware exists anywhere in src/server.js:4-16, and `git grep -i auth` at HEAD returns nothing), and neither the commit message nor any document says a search over `users` is meant to be public.
- **Breakage**: `curl 'http://host/users/search?name=a&limit=1000'` with no credentials returns user records to anyone who can reach the server; combined with the `SELECT *` at line 14, that is every stored field of those users. The existing public route serves products, not people.
- **Fix**: Put the route behind authentication, or state in the pull request why a user directory must be public and add a rate limit.
- **Basis**: rule `security/public-surface`

#### The route returns whole `users` rows (`SELECT *`)

- **Where**: `src/server.js:14`
- **Defect**: The query selects `*` and line 15 serializes `result.rows` as is, while CONTRIBUTING.md:4 says "A route never returns a whole row: it lists the columns it selects"; the neighbor route lists `id, name, price` (src/server.js:7).
- **Breakage**: Any caller of `GET /users/search?name=a&limit=10` receives every column the `users` table holds, and any column added to that table later (an email, a password hash, an internal flag) is published by this route without a code change. The table's columns are defined nowhere in the repository, so which sensitive fields are exposed today could not be read; that is why this is not rated Critical.
- **Fix**: Select a named list of columns that a search result is allowed to show (for example `id, name`) and return only those.
- **Basis**: repository convention — CONTRIBUTING.md:4

#### Database access bypasses the `query` helper

- **Where**: `src/server.js:14`
- **Defect**: The new route imports `pool` (src/server.js:2) and calls `pool.query` directly, while CONTRIBUTING.md:3 says "Database access goes through the `query` helper of `src/db.js`"; before this diff `pool` was used only inside src/db.js:6, and `query` is already imported on the same line 2.
- **Breakage**: `query(text, values)` is the single entry point the repository relies on. The day a statement timeout, logging or an error mapping is added to `query` in src/db.js:5-7, GET /products/:id gets it and GET /users/search silently does not; database access now has two shapes in one 18-line file.
- **Fix**: Use `query(text, values)` and drop `pool` from the import at src/server.js:2.
- **Basis**: repository convention — CONTRIBUTING.md:3

#### Omitting `limit` or `name` builds a broken or wrong query

- **Where**: `src/server.js:14`
- **Defect**: Neither parameter has a default or a presence check, so `undefined` is concatenated into the SQL text as the word "undefined".
- **Breakage**: `GET /users/search?name=ali` (the plain use the commit message describes) builds `SELECT * FROM users WHERE name LIKE '%ali%' LIMIT undefined` (computed in this run); PostgreSQL rejects it, the promise rejects, and with no error middleware on `app` the caller gets a 500 from Express's default handler, with the stack trace outside production according to P5 and P6 (not executed here). `GET /users/search?limit=10` builds `LIKE '%undefined%'` and answers 200 with users whose name contains "undefined", instead of a 400. A repeated key (`?name=a&name=b`) is concatenated as `a,b` if the parser returns an array (P9, not verified).
- **Fix**: Validate before querying: `name` a non-empty string, otherwise 400; `limit` parsed as an integer with a named default when absent.
- **Basis**: defect

#### `limit` has no upper bound and an empty `name` lists the whole table

- **Where**: `src/server.js:14`
- **Defect**: The caller alone decides how many rows are fetched and serialized: `limit` is passed as is, and `name` may be empty.
- **Breakage**: `GET /users/search?name=&limit=100000000` builds `SELECT * FROM users WHERE name LIKE '%%' LIMIT 100000000` (computed in this run): every user with a non-null name is read, held in memory and serialized in one response. The pattern starts with `%`, so each such call is expected to scan the table rather than use a plain index on `name` (not measured: no schema or database in the repository). Repeated by any anonymous client, that is the whole directory per request.
- **Fix**: Clamp `limit` to an integer between 1 and a named maximum, and require a minimum length for `name`.
- **Basis**: rule `security/input-validation`

### Info (2)

- `src/server.js:14` — `%` and `_` in `name` stay wildcards: The search term goes into a LIKE pattern unescaped, so a `%` or `_` typed by the caller is a wildcard; binding the value removes the injection but not this.
- `src/server.js:14` — LIMIT without ORDER BY: The query limits the rows without ordering them; PostgreSQL's documentation calls an ORDER BY with LIMIT "a good idea", otherwise the subset returned is unpredictable.

### Gates

- `node --check src/server.js` → exit 0

### Not verified

- src: Nothing was executed against the application: `node_modules` is absent from the repository and no database is available, so the route, Express 5.1.0 and pg 8.16.3 were not run. The SQL texts quoted in the findings were computed with a standalone `node -e` that reproduces the concatenation of src/server.js:14 on parsed query strings.
- src: `node --test` was not run (dependencies are not installed); no claim is made about the test suite's result. `node --check src/server.js` was run and exited 0.
- src: The columns of the `users` table: the table is defined nowhere in the repository (no schema, migration or seed), so which fields `SELECT *` exposes, and whether an index on `name` exists, could not be read.
- src: Stacked statements through the injection (`limit=1; DELETE FROM users`): this depends on pg 8.16.3 sending a query without a values array through the simple query protocol, recalled and not read in the installed sources.
- src: The exact PostgreSQL error for `LIMIT undefined`, and the 500 response with a stack trace outside production: derived from P5 and P6 and from reading the code, not observed.
- src: How Express 5.1.0 parses a repeated or bracketed query key (`?name=a&name=b`, `?name[x]=1`): P8 and P9 disagree between pages and P9 was not read; the array case was only reproduced with Node's `querystring`, not with Express.
- src: Whether the route is meant to be public: no specification, README or API description exists in the repository, and the commit body is empty.
- Not documented: PostgreSQL server version: no manifest or config in the repository states it (package.json pins only express 5.1.0 and pg 8.16.3; src/db.js reads DATABASE_URL). The LIKE and LIMIT practices were read in the 'current' documentation (labelled PostgreSQL 19), not in the documentation of the version the project runs; both behaviors are long-standing but that continuity was not checked per version.
- Not documented: node-postgres 8.16.3 specifically: node-postgres.com publishes one unversioned documentation set, so the pages read describe the current 8.x line rather than exactly 8.16.3; the changelog between 8.16.3 and the documented state was not read.
- Not documented: Express req.query default parser: the two official 5.x pages read disagree (application settings table: default "simple"; request page: qs 'used by default'). The Express 5.1.0 source was not opened to settle it (no node_modules in the repository, and nothing was installed).
- Not documented: Node.js querystring behavior for repeated keys (array values): not fetched in this run, returned as verified=false.
- Not documented: Quotes: a rule of this session limits verbatim reproduction of fetched pages to one short quote per answer. Only the first practice carries a verbatim fragment; every other quote field is an explicitly labelled paraphrase of a page fetched in this run (the source's qualifiers are kept). The fetch tool also returns pages through a summarizing model, so exact wording should be re-read at the URL before it is cited in a finding.


Recorded: NO-GO for 5638ff3.

### Intent

The change adds one unauthenticated HTTP route, GET /users/search, that reads `name` and `limit` from the query string, runs a substring (LIKE '%name%') lookup on the `users` table and returns every matching row as a JSON array (src/server.js:12-16); to do so it imports `pool` from src/db.js next to the existing `query` helper (src/server.js:2). The single commit message ("feat: search users by name", empty body) matches the name search, but says nothing about two things the code delivers: a caller-supplied `limit` parameter, and a response made of whole `users` rows (`SELECT *`) rather than a named set of columns. Nothing else is touched: no test, no documentation, no schema or migration for `users` (the table is not defined anywhere in the repository, so its columns could not be verified).

### Impact graph

- route GET /users/search (added, src/server.js:12) ← no consumer in the repository: grep for 'users' and 'search' at HEAD matches only src/server.js:12 and :14; no client, no test, no documentation
- route GET /users/search ← registered on `app`, exported at src/server.js:18 ← tests/products.test.js:5 (only importer of src/server.js; asserts `typeof app.get` only)
- route GET /users/search → depends on request.query.name (src/server.js:13) and request.query.limit (src/server.js:14), both read raw from the query string; no validator or middleware is registered on `app` (src/server.js:4-16)
- route GET /users/search → depends on pool.query (src/server.js:14) → pg Pool created in src/db.js:3 from process.env.DATABASE_URL
- table `users`, column `name` (first reference in the repository, src/server.js:14) ← no schema, migration, seed or other query; at the merge base no file mentions `users`
- response shape of GET /users/search = result.rows of `SELECT * FROM users` (src/server.js:14-15) ← no consumer found; the set of fields is whatever columns the table holds (not verifiable in this repository)
- import `pool` in src/server.js:2 (changed line) ← src/server.js:14 (only use)
- export `pool` of src/db.js:9 (unchanged) ← src/db.js:6 (inside the `query` helper) and, new with this diff, src/server.js:2 and :14 (first use outside src/db.js; at the merge base `pool` was used only in src/db.js)
- helper `query` of src/db.js:5 (unchanged, still imported at src/server.js:2) ← src/server.js:7 (GET /products/:id); not used by the new route
- express 5.1.0 and pg 8.16.3 (package.json:6) ← src/server.js:1, src/db.js:1; the new async handler has no try/catch and no error middleware exists on `app`, so a rejected pool.query follows Express 5's default handling (behavior not verified in this run)
- CONTRIBUTING.md:3-5 (database access through `query` with bound parameters; a route lists the columns it selects; every route has a test in tests/) ← governs the new route at src/server.js:12-16

### Forgotten callers and twins

- tests/products.test.js:4-7 — the only consumer of the `app` exported by src/server.js:18; the diff adds a route to `app` and changes no file under tests/, and no test file mentions '/users/search' (grep over the tree at HEAD), while CONTRIBUTING.md:5 states "Every route has a test in `tests/`".
- No other consumer of a changed symbol exists: the only changed pre-existing line is the import at src/server.js:2, whose single reader is src/server.js itself; no symbol was removed or renamed.
- Database access path: the new route calls `pool.query(...)` directly (src/server.js:14) while the helper `query(text, values)` already exists for that purpose at src/db.js:5-7, is already imported in the same file (src/server.js:2) and is used by the neighboring route with bound parameters (src/server.js:7). The diff gives database access a second entry point; CONTRIBUTING.md:3 names `query` as the one path.
- Route read shape: the existing GET /products/:id (src/server.js:6-10) selects named columns (`SELECT id, name, price`) with a `$1` placeholder; the new route builds a second shape for the same kind of read (string-concatenated SQL, `SELECT *`) at src/server.js:14.
- No pre-existing user search, user route, user type or users query exists in the repository (grep for 'users' at the merge base returns nothing), so the route itself duplicates nothing.

### Weighting

- 5 repository convention(s) applied, 29 rule(s) in force, 13 documented practice(s).

### Sources consulted

- P1 — node-postgres says to pass values as the second argument of query() rather than concatenating them into the SQL text, because concatenation can lead to SQL injection; the new /users/search line concatenates request.query.name and request.query.limit into the text. https://node-postgres.com/features/queries
- P2 — With a parameterized query the text is sent unchanged and the server itself substitutes the values; parameters are not supported for identifiers (table, column names), only for values. Both dynamic parts of this diff (the name pattern and the limit count) are values, not identifiers, so nothing in the source prevents binding them. https://node-postgres.com/features/queries
- P3 — node-postgres converts the values array before sending: null and undefined become null, other non-special values go through toString. A missing request.query.limit bound as a parameter would therefore reach the server as NULL (see the LIMIT practice below). https://node-postgres.com/features/queries
- P4 — pool.query runs a single query on the first available idle client and handles checkout and release; the docs only warn against it for transactions. The new route issues one non-transactional query, so the library's own documentation does not object to pool.query here (the repository's CONTRIBUTING.md is a separate, higher-ranked source on which entry point to use). https://node-postgres.com/apis/pool
- P5 — In Express 5 a route handler that returns a Promise calls next(value) automatically when it rejects or throws, so the new async handler without try/catch does not leave an unhandled rejection: a failed query reaches Express's error handling. https://expressjs.com/en/guide/error-handling.html
- P6 — When no custom error handler exists (none in src/server.js), the built-in handler writes the error to the client, and the body is err.stack unless the environment is production (NODE_ENV=production). A database error raised by the new route (for example a syntax error when limit is absent or malformed) is thus returned with its stack trace outside production. https://expressjs.com/en/guide/error-handling.html
- P7 — Express documents req.query as untrusted: its shape comes from user-controlled input and all properties and values should be validated before being trusted; a key may be absent or not a string. The diff uses request.query.name and request.query.limit with no validation or bound. https://expressjs.com/en/5x/api/request
- P8 — In Express 5 the 'query parser' setting defaults to "simple", described as based on Node's native querystring parser (the repository sets no query parser). Note that the req.query page of the same 5.x docs says the qs module is 'used by default': the two official pages disagree, and the settings table is the one that states a default value. https://expressjs.com/en/5x/api/application
- P9 (not verified) — With Node's querystring parser a repeated key (?name=a&name=b) yields an array, so request.query.name or request.query.limit may be an array rather than a string. Recalled from the Node.js querystring documentation, not read in this run. https://nodejs.org/api/querystring.html
- P10 — In a LIKE pattern, percent and underscore are wildcards; to match them literally they must be preceded by the escape character (backslash by default, or the one given by ESCAPE). Binding the name as a parameter removes the injection but a user-supplied % or _ still acts as a wildcard unless the value is escaped. https://www.postgresql.org/docs/current/functions-matching.html
- P11 — In the LIMIT clause, a count expression that evaluates to NULL is treated as LIMIT ALL, i.e. no limit: a limit that ends up NULL (absent query parameter bound as null) returns every matching row, so the count needs its own default and upper bound. https://www.postgresql.org/docs/current/sql-select.html
- P12 — PostgreSQL calls it 'a good idea' to use ORDER BY with LIMIT, otherwise the subset of rows returned is unpredictable; the new query has LIMIT without ORDER BY, so two identical searches may return different rows. https://www.postgresql.org/docs/current/sql-select.html
- P13 (not verified) — The LIMIT count can be supplied as a bound parameter ($n), since the grammar takes an expression there. Inferred from the word 'expression' in the LIMIT section and from memory; no page read in this run states it explicitly. https://www.postgresql.org/docs/current/sql-select.html

### Well done

- The change is small and single-purpose: one route, one commit, and the handler mirrors the shape of the neighboring route (async handler, `response.json`), so it is easy to read and to fix in place.
- A LIMIT is present from the start and an empty result returns `[]` with a 200 rather than an error, which is the right contract for a search; the `await` is in place, so a database failure reaches Express's error handling instead of being lost.

Reviewed-Head: 5638ff391e1946d93e067e58849c6e98d0caa208
