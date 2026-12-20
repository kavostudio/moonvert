# Moonvert architecture

## How Electron converts a file

1. [Electron startup](../src/main/index.ts) handles Finder opens, creates the window, registers IPC handlers and coordinates cleanup. The [file handler](../src/main/ipc/file-handler.ts) handles dialogs, temporary files, export and clipboard operations.
2. The [renderer model](../src/renderer/routes/main/model.ts) tracks the queue with Effector and builds requests. [Format rules](../src/shared/config/converter-config.ts) determine allowed conversions. [Conversion types](../src/shared/types/conversion.types.ts) describe requests, progress and results.
3. The [preload bridge](../src/preload/conversion.ts) sends requests over [Electron IPC](../src/shared/ipc/ipc-config.ts). The [batch handler](../src/main/ipc/conversion-handler.ts) checks licensing, forwards progress and counts a batch once if at least one conversion succeeds.
4. The [converter registry](../src/main/converters/index.ts) selects a converter. The [conversion manager](../src/main/converters/conversion-manager.ts) limits concurrency and cancels running and queued jobs together.
5. Converters write [temporary outputs](../src/main/converters/base/base-converter.ts). Saving to a folder is a separate step. The file handler resolves duplicate names and copies results to the destination.

## Runtime dependencies

| Files                   | Engine                    | Execution                                                       |
| ----------------------- | ------------------------- | --------------------------------------------------------------- |
| Images                  | ImageMagick WASM          | Node worker                                                     |
| JSON, YAML, PLIST, TOML | Structured data libraries | Node worker                                                     |
| Video and audio         | FFmpeg                    | Child process                                                   |
| Documents and ebooks    | Pandoc                    | Child process                                                   |
| Geospatial              | Python and GeoPandas      | Python script in development, packaged executable in production |

[Electron Vite](../electron.vite.config.ts) builds the worker entry points. [Electron Builder](../electron-builder.ts) controls which binaries ship. A successful renderer build alone cannot verify either runtime path.

## Running without Electron

The engine receives [paths, encoder selection and logging](../src/main/converters/runtime.ts) from its host. The [Electron adapter](../src/main/ipc/conversion-runtime.ts) resolves app resources. License checks, settings, dialogs and exports stay in Electron.

The [development CLI](../src/cli/index.ts) runs under Node 22. Vite bundles the CLI and worker dependencies. The image worker loads its WASM file separately. Build it with `pnpm compile:cli` or run `pnpm test:cli` to build and test. For FFmpeg and Pandoc it checks `dist` before PATH. Geospatial work needs the bundled helper or a Python environment with GeoPandas.

```sh
node dist/cli/moonvert.mjs formats
echo '{"outputDirectory":"out","conversions":[{"fileId":"1","sourcePath":"input.json","sourceFormat":"json","targetFormat":"yaml"}]}' | node dist/cli/moonvert.mjs convert
```

On Apple Silicon, `pnpm build:cli` retrieves [verified native dependencies](../CONTRIBUTING.md#native-dependencies) as needed and creates a local helper. Move the entire `dist/standalone` folder together and run `./moonvert formats` or `./moonvert convert` inside it. The helper bundles a verified Node runtime and native ARM64 FFmpeg. The helper is unsigned and intended for local integration testing.

`pnpm test:standalone` rebuilds the helper, copies it outside the checkout and converts a batch with all five engines using only system directories on PATH.

Send one batch per process with unique file IDs. Read newline-delimited JSON progress and results on stdout and diagnostics on stderr. SIGINT cancels the batch. A failed file produces a nonzero exit code while successful files remain available at their returned `tempPath`. The caller owns those outputs.
