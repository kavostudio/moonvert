---
name: commit-changes
description: Prepare focused Moonvert commits when the user asks to commit or split changes.
---

# Commit changes

Check the branch, status, staged and unstaged diffs, and new files. Confirm the [target branch](../../../CONTRIBUTING.md) and separate unrelated work. Preserve existing staging outside the requested scope.

Group changes by independently reversible behavior. Stage specific paths or hunks. Inspect the staged patch and run `git diff --cached --check`. Check for secrets, user files, generated binaries and private references.

Use a short conventional subject such as `refactor: isolate worker path resolution`. Verify each resulting commit and remaining status. Leave pushing, tagging and releases to their own explicit requests.
