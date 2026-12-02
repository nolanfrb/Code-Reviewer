## What changes

<!-- What a user of the plugin gets or stops getting. One concern per pull request. -->

## How it was checked

<!-- The commands you ran and what they printed. For a workflow change, the test that covers it. -->

- [ ] `bun run check` passes
- [ ] `claude plugin validate . --strict` passes, when a manifest, a skill or a hook changed
- [ ] `CHANGELOG.md` has a line under "Unreleased", when the change is visible to users
- [ ] A new setting is in `src/config.mjs`, `schema/config.schema.json`, the README and the `rules` skill
