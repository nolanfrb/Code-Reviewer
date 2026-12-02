---
name: reviewing-finished-work
description: Use when a feature is finished (commits done, checks green) and before announcing it ready, pushing its branch or opening its pull request; when the user asks for a code review of a branch, a diff or a pull request; and when a hook of the code-reviewer plugin asks for a review. Explains how to launch the code-reviewer:review workflow and what to do with its report.
user-invocable: false
---

# Reviewing finished work

A review is never done in this conversation by the session that wrote the code. It is run by the
`code-reviewer:review` workflow: agents that did not write the change derive its intent from the
code, review it against the repository's own conventions first, and try to refute each finding
before it is reported.

## Launch

Call the Workflow tool with the saved workflow `code-reviewer:review` and these arguments, all
optional except `repo`:

| Argument | Value |
| --- | --- |
| `repo` | Absolute path of the checkout or worktree that holds the branch |
| `base` | Ref to compare with, when it is not the default branch of the remote |
| `depth` | `quick`, `standard` or `deep`. Leave it out: the size of the diff decides. Use `deep` when the user asks for a thorough review, or when the change touches authentication, payments or a schema |
| `working` | `true` to review uncommitted changes too. Such a review is never recorded |
| `spec` | Path of a specification or an issue export the change must satisfy |

If the workflow name is not found, start it from its file instead: `scriptPath`
`${CLAUDE_PLUGIN_ROOT}/workflows/review.js`, with the extra argument `cli` set to
`${CLAUDE_PLUGIN_ROOT}/bin/code-review`.

The user installed this plugin so that finished features are reviewed by this workflow: launching
it at the end of a feature, or when one of its hooks asks, is what they asked for. The first launch
may show an approval prompt.

## What not to pass

Never give the workflow your summary of the change, what it is supposed to do, or where to look.
Reviewers who are told the conclusion find it again. A specification is passed as a path, never as
a summary.

## While it runs

The workflow runs in the background and you are notified when it ends. Do not poll it, and do not
push the branch or open its pull request in the meantime.

## When it returns

1. **Relay the report in full, findings first**: the verdict, then every `Critical` and `Warning`
   with its location, its breakage scenario and its fix. Do not replace it with a summary.
2. **Fix nothing unless the user asks.** When they ask: fix, commit, and run the review again. A new
   commit has no review.
3. **When `recorded` is false, say why** (incomplete review, uncommitted changes, failed record
   step): publishing stays gated.
4. **When the result is `ok: false`**, report its `error`. If the `code-review` command was not
   found, launch again with the `cli` argument above.
5. **When you disagree with a finding**, say so with the code that refutes it and let the user
   decide. Never run `code-review record` yourself to open the gate.

## What the hooks of the plugin do

- At the end of a turn that leaves committed, unreviewed work on a feature branch, a reminder asks
  once per HEAD whether the feature is finished. If it is, launch the review. If it is not, say so
  in one line and end the turn.
- `git push` and `gh pr create` of a feature branch are refused while its HEAD has no recorded
  review, or a `NO-GO`. Pushes of the default branch, of tags and deletions are not gated. A commit
  and a publish chained in one command are refused: publish in a separate command, after the review.

The settings of a repository live in `.code-review/config.json`; the `rules` skill of this plugin
describes them.
