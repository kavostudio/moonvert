# Working on Moonvert

Moonvert 1.x is a shipping macOS file converter. Keep conversions local, preserve originals and keep the Electron app usable while extracting the engine. Keep platform code at the edges. Measure idle resource use when introducing background work.

## Start here

Inspect the working tree and the relevant callers before editing. Preserve unrelated work. Follow the user's requested scope. Public contributions need no private tracker access.

| Task                                   | Read                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Trace a conversion or locate an engine | [Architecture](docs/architecture.md)                                                                             |
| Change code                            | [Pattern catalog](.agents/patterns/CATALOG.md) and the entries that apply                                        |
| Compare architectural options          | [Technical advisor](.agents/roles/technical-advisor.md)                                                          |
| Resume tracked maintainer work         | [Linear task](.agents/skills/linear-task/SKILL.md)                                                               |
| Run or verify the app                  | [Development](docs/development.md)                                                                               |
| Review the complete change             | [Pattern reviewer](.agents/roles/pattern-reviewer.md)                                                            |
| Commit or prepare a PR                 | [Commit changes](.agents/skills/commit-changes/SKILL.md) or [pull request](.agents/skills/pull-request/SKILL.md) |
| Address recurring engineering feedback | [Learn from feedback](.agents/skills/learn-from-feedback/SKILL.md)                                               |

Use the roles as checklists during your own work. Keep changes independently reviewable. Extract behavior in place before moving directories.

## Protect existing users

- Preserve Electron IPC, progress, cancellation, settings, licensing and updates during extraction. Keep the official build's license check and usage accounting at the application boundary.
- Use synthetic inputs and a temporary export directory. Preserve duplicate-name handling. Clean up only files owned by the job.
- Never commit user files, secrets, signing material or debug logs. Reserve signing, release and publishing commands for explicitly requested release work.

## Branches and handoff

Follow [CONTRIBUTING.md](CONTRIBUTING.md). Branch 2.0 work from `release/v2.0.0` and target it in PRs. Target `main` for 1.x fixes. Use descriptive lowercase names such as `refactor/extract-conversion-core`. Keep private tracker identifiers, links and planning notes out of all public Git and GitHub content.

Run relevant checks, review the complete change and report results and gaps. Keep tracked decisions and progress in Linear. Link public PRs from the private issue when updating it. Commit, push or publish only within the requested scope.
