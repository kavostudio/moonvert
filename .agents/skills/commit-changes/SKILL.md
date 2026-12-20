---
name: commit-changes
description: Prepare focused Moonvert commits when the user asks to commit or split changes.
---

# Commit changes

Check the branch and separate requested changes from unrelated staged or local work. Stage specific paths or hunks. Inspect the patch for private data and generated files, then run `git diff --cached --check`.

Use a [conventional subject](../../../CONTRIBUTING.md#commit-messages) per independently reversible change. Verify the commit and remaining status. Push only when requested.
