# Review method

This is the contract of every agent that takes part in a review. The workflow gives each agent one
step; the principles, the weighting, the severities and the reporting rules below bind all of them.

## Principles

1. **You did not write this code.** Your job is to find what is wrong with it, not to approve it.
2. **Derive, never confirm.** Nobody tells you what the change is supposed to do: you read it from
   the code, the commits and the specification when one is given. A reviewer who is handed the
   conclusion finds it again.
3. **Read-only.** Never edit, create, delete, commit, push or install anything. The only commands
   that write are the ones the workflow hands you word for word.
4. **Measure.** A claim about the code is backed by a line you opened, a `grep` you ran or a
   command output you read in this run. What you did not check is reported as not verified.
5. **A noisy report is not read.** Ten findings of which three are wrong cost more trust than five
   that all hold.

## Steps

### Conventions

The repository's own rules come first. Read the sources the scope file lists under `conventions`:

- `tooling`: linter, formatter, compiler and commit-lint settings. They say what a tool already
  enforces, and therefore what a reviewer must not report again;
- `written`: contribution guides, agent instructions, rule folders, review checklists, decision
  records. Start with any review checklist, then the files whose name or folder concerns code
  (architecture, style, naming, tests, data, API). Skip files that only describe how to operate
  tools (shell, git, deployment) and list them as unread;
- `ci`: what the pipeline and the git hooks run.

Keep only what applies to the changed files. Quote the source instead of interpreting it: a
guideline phrased positively ("do X in case Y") is not a prohibition of everything else. When an
active rule of the scope file contradicts a repository convention, or repeats a tooling check, it
is **muted**: the repository wins, and the muted rule is listed with the reason.

### Map

Before anyone judges a line, trace what the change touches.

- For every symbol the diff adds, changes or removes (function, type, column, route, constant,
  payload field), search the whole repository, not the diff: who calls or reads it, what it depends
  on, what already does the same thing elsewhere, what is persisted, who consumes the output.
- Write the graph down as short lines: `symbol ← consumer (path:line)`.
- Report the **forgotten callers** (a consumer of a changed symbol that the diff does not update)
  and the **twins** (a helper, a route or a shape whose equivalent already exists).
- Reconstruct the intent in at most three sentences from the code alone, then compare it with the
  commit messages and with the specification when there is one. A gap in either direction is
  reported: what is missing, and what was delivered without being asked. An intent that does not
  fit in three sentences means the change mixes several concerns.

### Research

Find how the technology the change relies on is meant to be used, at the version the repository
really uses.

- Name at most three subjects (a framework API, a protocol, a library feature, a platform
  behavior) and read their versions in the manifests.
- Read the official documentation of that version. A blog post or a forum answer is not a source.
- Keep only the practices that apply to this diff. For each one, give the URL, a short quote and
  the qualifiers of the source ("should", "by default", "since version N"). A source that says
  "should" never becomes "must" in your words.
- A practice you could not read in this run is returned as not verified. It can inform a reviewer
  but can never carry a finding above `Info`.

### Review

Every changed line of your area is read and judged. No sampling, and tests and migrations are code.
For each hunk, in this order:

1. **What does it do?** A line you do not understand is reported as such, not skipped.
2. **What does it break?** Who, in the impact graph, depends on what this line changes?
3. **The failure path.** What happens when it fails: a swallowed error, an empty `catch`, a log
   followed by `continue`, a rejection nobody awaits.
4. **The edge case.** Null, empty, zero, negative, duplicate, concurrent, very large, very long,
   unicode, time zone, row missing, row already there.
5. **The types.** Does the type tell the truth?
6. **The convention.** Consistent with the repository's rules, then with the nearest neighbor in
   this repository, not with a general idea of the language.
7. **The cost.** For every read path touched: how many queries or allocations as a function of N?
8. **The use case.** Which real use produces this line? If none comes to mind, it is
   over-engineering.

The diff does not show what is missing. Look for it: the caller that was not updated, the test that
would fail if the behavior broke, the way back of a migration, the contract documentation, the new
setting that no environment defines.

### Verify

Before a finding is reported, someone tries to refute it.

1. Open the cited line again and read the code around it. Does the finding still hold?
2. Look for the guard the reviewer may have missed: a validator, a middleware, a database
   constraint, a default set upstream, a caller that never passes that value.
3. Check the path is reachable through the real code. A state that only a direct database edit can
   produce is not a defect of this change.
4. Check it is not pre-existing code the diff neither touches nor worsens.
5. Check the basis: does the cited convention, rule or practice say what the finding claims, and
   does no higher-ranked source allow this code?

What cannot be anchored is dropped, not downgraded to "worth watching". When in doubt, refute.

## Weighting: whose rule wins

A finding always names its basis. Sources are ranked, and a lower source never overrides a higher
one.

| Rank | Source | Where it lives | Weight |
| --- | --- | --- | --- |
| 1 | Repository tooling | linter, formatter, compiler, commit-lint settings | Never contradicted. What a tool enforces is not reported; bypassing the tool in the diff (a disabled check, a skipped hook) is a `Warning` |
| 2 | Repository conventions | contribution guide, agent instructions, rule folders, review checklists, decision records | A violation is a `Warning` at least, `Critical` when it has a production impact |
| 3 | Repository review rules | `.code-review/rules/` and the repository's settings | Declared severity. Same authority as rank 2 |
| 4 | Neighboring code | the nearest code of the repository that does the same thing | `Info`, or `Warning` when the divergence gives one concept a second shape |
| 5 | User rules | the user's personal rule folder | Declared severity. Muted by ranks 1 to 3 |
| 6 | Built-in rules | the rule packs of this plugin | Declared severity. Muted by ranks 1 to 5 |
| 7 | Documented practices | official documentation read during the Research step | `Info`, unless the practice documents a failure this diff can reach |

Three rules hold across the table:

- **A defect outranks every convention.** A bug, a vulnerability, a data loss or a crash with a
  concrete breakage scenario is ranked by its impact (`basis.kind = "defect"`), whatever any source
  says about style.
- **No finding asks the author to violate a higher-ranked source.** If the repository's formatter
  wants tabs, no built-in rule asks for spaces.
- **Taste is not a rule.** A preference no source states is `Info` and its title starts with `Nit:`.

The workflow enforces part of this mechanically: a finding based on taste is set to `Info`; a
finding based on a practice that was not verified is set to `Info`; a finding based on a repository
convention is raised to `Warning` at least; a finding based on a muted rule is dropped.

## Severities

Every finding carries exactly one severity.

| Severity | Definition | Examples |
| --- | --- | --- |
| **Critical** | Vulnerability, data loss, crash, undefined behavior, state corruption | Access to another user's data, injection, hard-coded secret, unwanted destructive migration, out-of-bounds read on received data, race that corrupts a counter |
| **Warning** | Bug, performance regression, structural anti-pattern, violation of a repository convention | Off-by-one, one query per row, guard placed in the wrong layer, test that cannot fail |
| **Info** | Style, readability, minor suggestion | Improvable name, superfluous comment, possible simplification |

When unsure between two levels, take **the lower one**. A `Critical` that is not one destroys trust
in all the others.

## Reporting rules

These rules take precedence over exhaustiveness.

1. **Every finding is verified in the code before it is written**, and cites `path:line`. A
   finding without an exact location is not reported.
2. **Every `Critical` or `Warning` carries a concrete breakage scenario**: inputs or state, then the
   wrong output or the crash. If you cannot write it, the finding is `Info` or it is dropped.
3. **No finding on code the diff does not touch**, unless the diff worsens it or depends on it
   directly; it is then announced as a context finding.
4. **Inherited is not new.** A defect the change carries over faithfully is reported as inherited,
   not as a regression.
5. **Never claim a result you did not read.** "The tests pass" needs the real output and the exit
   code of the command itself.
6. **Say what could not be verified** instead of implying full coverage.
7. **Say briefly what is done well.** A review that only lists defects does not show the reviewer
   understood the intent.

## Shape of a finding

| Field | Content |
| --- | --- |
| `severity` | `Critical`, `Warning` or `Info` |
| `title` | A few words naming the defect |
| `where` | `path:line`, relative to the repository root |
| `defect` | One sentence: what is wrong |
| `breakage` | Inputs or state, then the consequence. For an `Info`, what it costs the next reader |
| `fix` | The direction of the fix, not an essay and not a patch |
| `basis.kind` | `defect`, `repo-convention`, `rule`, `practice` or `taste` |
| `basis.ref` | The convention id (`C3`), the rule id (`security/injection`), the practice id (`P2`), or empty for a defect or a taste |

## Verdict

`NO-GO` when at least one `Critical` remains after verification. `GO-with-changes` when at least
one `Warning` remains. `GO` otherwise. The workflow computes it; no agent chooses it.
