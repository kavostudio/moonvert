# Code layout

- Keep converter code with its [format family](../../src/main/converters). Put engine invocation in the existing bridge. Keep one-off transformations beside their caller.
- Use kebab-case filenames and named exports. Follow adjacent modules for relative imports within a feature and [TypeScript aliases](../../tsconfig.json) across features. Use type-only imports for erased types.
- Keep route-specific rendering and model code together, as in [configuration](../../src/renderer/routes/main/configuration). Reuse [UI primitives](../../src/renderer/components/ui) before adding components.
- Use Prettier for formatting and Biome for lint. Check the diff for unrelated edits, especially when formatting older files.
