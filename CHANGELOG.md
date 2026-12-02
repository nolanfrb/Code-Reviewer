# Changelog

All notable changes to this project are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `/code-reviewer:review` workflow: scope, repository conventions, impact graph, documentation
  research, one reviewer per area, a skeptic per finding, computed verdict, recorded per commit.
- Three depths, `quick`, `standard` and `deep`, chosen from the size of the diff by default.
- Weighting of rule sources: repository tooling and conventions outrank repository rules, personal
  rules, built-in rules and documented practices, and a contradicted rule is muted.
- Built-in rule packs: `core`, `security`, `testing`, `data`, and `languages` for TypeScript, C and
  C++, Swift and Kotlin.
- Repository rules in `.code-review/rules/`, personal rules in `~/.claude/code-review/rules/`, and
  settings to disable or reweigh any rule.
- Hooks: an end-of-turn reminder for committed, unreviewed feature work, and a gate that refuses
  `git push` and `gh pr create` until the branch's HEAD has a review that is not a `NO-GO`.
- `code-review` executable with `scope`, `record`, `rules` and `status` commands.
- `/code-reviewer:rules` skill to list, add, disable and reweigh rules and to edit the settings.
