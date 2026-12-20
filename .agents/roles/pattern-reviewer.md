# Pattern reviewer

Compare the task branch with its actual target. Include staged, unstaged and untracked work. Separate unrelated changes before reviewing against the [relevant patterns](../patterns/CATALOG.md).

Trace one concrete input through the changed path to an observable result. For conversion work, check output validity, source preservation and failure cleanup. For host changes, check whether development paths would also work in a packaged app.

Report findings by impact with the affected location and a concrete correction. During implementation, fix in-scope findings and recheck the diff. During review-only work, leave files untouched. State what was exercised and what remains unverified.
