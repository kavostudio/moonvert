# Working on Moonvert

Moonvert converts files locally on macOS. Keep the shipping Electron app working while extracting the portable engine.

## Where to start

Inspect the working tree and the callers affected by the task. Read only the relevant guides.

| Task                                            | Guide                                                          |
| ----------------------------------------------- | -------------------------------------------------------------- |
| Add a format or change conversion behavior      | [Conversion engine](.agents/patterns/conversion-engine.md)     |
| Change IPC, workers, binaries or native clients | [Platform boundaries](.agents/patterns/platform-boundaries.md) |
| Change React screens or Effector models         | [Renderer state](.agents/patterns/state-management.md)         |
| Trace the system or evaluate a design           | [Architecture](docs/architecture.md)                           |
| Set up, run or verify the app                   | [Contributing](CONTRIBUTING.md#development-setup)              |

## Protect existing users

- Preserve progress, cancellation, settings, licensing and updates during extraction.
- Keep source files intact. Preserve duplicate-name handling and clean up only files owned by the job.
- Measure idle CPU and memory when adding background work.
- Keep user files, secrets, signing material and debug logs out of Git. Reserve release commands for explicit release requests.

## Workflow

Use descriptive branches such as `refactor/extract-conversion-core`. Target `release/v2.0.0` for 2.0 work and `main` for 1.x fixes. Keep private tracker IDs, links and planning notes out of Git and GitHub.

- [Linear task](.agents/skills/linear-task/SKILL.md) for tracked maintainer work. Public contributors need no tracker access.
- [Commit changes](.agents/skills/commit-changes/SKILL.md) and [pull request](.agents/skills/pull-request/SKILL.md) when requested.
- [Learn from feedback](.agents/skills/learn-from-feedback/SKILL.md) for recurring engineering mistakes.

## Before finishing

Review the full diff against the target, including local and untracked changes. Preserve unrelated work. Run the [relevant checks](CONTRIBUTING.md#verification) and report what passed, what failed and what remains unverified.
