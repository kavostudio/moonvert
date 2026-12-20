# Renderer state

The [main Effector model](../../apps/desktop/src/renderer/routes/main/model.ts) owns the queue and file lifecycle. The [configuration model](../../apps/desktop/src/renderer/routes/main/configuration/model.ts) owns the wizard step and group selections. Update the owning model and derive values for the view.

Use events for user intent, effects for asynchronous work and `sample` to connect them. Export the feature's public units through its existing `$$` object. Bind units with `useUnit` in [components](../../apps/desktop/src/renderer/routes/main/configuration/summary.tsx).

For batch changes, trace progress by file ID. Check mixed success and failure, cancellation, and starting a second batch. A finished conversion can still need export.
