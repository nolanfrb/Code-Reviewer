# Security

## Reporting a vulnerability

Report it privately through GitHub: open the
[Security tab](https://github.com/nolanfrb/Code-Reviewer/security/advisories/new) of this
repository and choose "Report a vulnerability". Please do not open a public issue.

Include what you ran, what you expected and what happened. You will get an answer as soon as the
report is read, and credit in the release notes unless you prefer otherwise.

Only the latest release is supported.

## What the plugin does on your machine

- **It runs a Node.js script from hooks.** `bin/code-review` runs before and after Claude's `git`
  and `gh` commands and at the end of a turn. It reads the command, runs read-only git commands,
  and writes small state files in the git directory of the repository and in
  `~/.claude/code-review/`. It makes no network request and has no dependency.
- **Its workflow starts agents.** They are told to stay read-only, and they run under your Claude
  Code permission rules and permission mode like any other agent. The plugin does not grant them
  anything.
- **It can run commands you configure.** The commands listed under `gates` in the settings are run
  by an agent, from the repository root, during a review.

## Reviewing code you do not trust

The settings and the rules of a repository are read from its working tree. A branch written by
someone else can therefore change `.code-review/config.json` to add a command to `gates`, add or
mute rules, or disable the gate, and the text of its files reaches the reviewing agents.

Before reviewing such a branch:

- read its diff of `.code-review/` first;
- keep Claude Code in a permission mode that asks before running commands;
- do not treat a `GO` on that branch as proof that the code is safe to run.

The publish gate is a guardrail for your own workflow, not a security boundary: it only sees the
commands Claude runs, and anyone with access to the repository can write the state files.
