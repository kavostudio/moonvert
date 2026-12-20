# Developing Moonvert

## Local setup

Use Node 22 from [the version pin](../.nvmrc) and pnpm 10.24.0 from [package.json](../package.json). Follow [the build guide](../README.md) for Mac prerequisites. Create a local `.env` from `.env.example` only if missing. Check [main environment validation](../src/main/main-env.ts) when startup fails.

- `pnpm install --frozen-lockfile` runs the project's postinstall build and dependency setup. An install with scripts disabled may leave Electron unavailable.
- `pnpm dev` starts the Electron application. Activate the existing Python environment first for geospatial work. The development bridge launches `python3` from PATH. On a fresh checkout, `pnpm python:setup` creates the environment. It deletes any existing `.venv` before rebuilding.
- `pnpm build:binaries` prepares external Mac tools. Development expects `dist/ffmpeg/darwin-arm64/ffmpeg` and `dist/pandoc/darwin-arm64/pandoc`. For Pandoc alone use [the download script](../scripts/download-pandoc-darwin.sh). The current `pandoc:build` script points to a missing file.

## T3 Code

[Project scripts](../t3.json) install locked dependencies when T3 creates a worktree. Setup waits for postinstall before starting the agent. Environment files, Python environments and external binaries stay local to each checkout. Configure them as needed. Dev stops when the thread settles. Compile builds the application without packaging it.

## Verification by scope

| Change                      | Suggested checks                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation               | Check relative links and run `pnpm exec prettier --check` on edited Markdown files.                                                                                                                 |
| TypeScript or IPC           | Run `pnpm typecheck`, `pnpm lint` and `pnpm compile:app`. Exercise the affected flow in development.                                                                                                |
| Engine, worker or export    | Convert a disposable fixture, open the output, check the original and try a failure or cancellation. Compare against the same input on the previous build.                                          |
| Resource paths or packaging | Test the relevant conversion in the packaged app. A light build omits external binaries. Use `BUILD_TYPE=standard pnpm build` with prepared binaries and appropriate local packaging configuration. |

There is currently no automated test script. Report what actually ran and distinguish development checks from packaged checks. A build alone does not exercise a conversion.

## Current tooling caveats

Prettier owns formatting. Biome checks lint rules and still reports a mismatched closing tag in [the renderer entry point](../src/renderer/index.html). Compare diagnostics with the starting tree before attributing failures to a change. Avoid broad write commands such as `pnpm format` and `pnpm lint:fix` during unrelated work.

`pnpm make:release` can commit, tag and push. The release scripts can publish artifacts. Keep them out of routine verification.
