# Renderer state

The [main Effector model](../../apps/desktop/src/renderer/routes/main/model.ts) owns the queue and file lifecycle. The [configuration model](../../apps/desktop/src/renderer/routes/main/configuration/model.ts) owns the wizard step and group selections. Update the owning model and derive values for the view.

Use events for user intent, effects for asynchronous work and `sample` to connect them. Export the feature's public units through its existing `$$` object. Subscribe to stores with `useUnit`. The renderer uses the global Effector scope, so call events and effects directly. Bind them with `useUnit` when a component needs a specific Effector scope.

For batch changes, trace progress by file ID. Check mixed success and failure, cancellation, and starting a second batch. A finished conversion can still need export.

## Forms

Use TanStack Form for editable drafts. Initialize `useForm` from the last applied values, validate with Zod and reuse engine schemas for conversion constraints. Keep draft-only fields local and map them to the engine request in `onSubmit`. Send the validated result through one Effector event.

Declare single-use defaults inline in `useForm` with `defaultValues: { ... } satisfies z.infer<typeof draftSchema>`.

See [image settings](../../apps/desktop/src/renderer/routes/main/configuration/image-settings.tsx). Check that closing discards edits, reopening restores applied values and hidden controls cannot affect the request.
