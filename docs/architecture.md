# Moonvert architecture

[Electron](../apps/desktop) and the [CLI](../apps/cli) bundle the same [engine](../packages/engine). The engine receives its runtime from the caller and has no Electron dependency.

## How Electron converts a file

1. [Electron startup](../apps/desktop/src/main/index.ts) handles Finder opens, creates the window, registers IPC handlers and coordinates cleanup. The [file handler](../apps/desktop/src/main/ipc/file-handler.ts) handles dialogs, temporary files, export and clipboard operations.
2. The [renderer model](../apps/desktop/src/renderer/routes/main/model.ts) tracks the queue with Effector and builds requests. [Format rules](../packages/engine/src/converter-config.ts) determine allowed conversions. [Conversion types](../packages/engine/src/conversion.types.ts) describe requests, progress and results.
3. The [preload bridge](../apps/desktop/src/preload/conversion.ts) sends requests over [Electron IPC](../apps/desktop/src/shared/ipc/ipc-config.ts). The [batch handler](../apps/desktop/src/main/ipc/conversion-handler.ts) checks licensing, forwards progress and counts a batch once if at least one conversion succeeds.
4. The [converter registry](../packages/engine/src/converters/index.ts) selects a converter. The [conversion manager](../packages/engine/src/converters/conversion-manager.ts) limits concurrency and cancels running and queued jobs together.
5. Converters write [temporary outputs](../packages/engine/src/converters/base/base-converter.ts). Saving to a folder is a separate step. The file handler resolves duplicate names and copies results to the destination.

## Runtime dependencies

| Files                   | Engine                    | Execution                                                       |
| ----------------------- | ------------------------- | --------------------------------------------------------------- |
| Images                  | ImageMagick WASM          | Node worker                                                     |
| JSON, YAML, PLIST, TOML | Structured data libraries | Node worker                                                     |
| Video and audio         | FFmpeg                    | Child process                                                   |
| Documents and ebooks    | Pandoc                    | Child process                                                   |
| Geospatial              | Python and GeoPandas      | Python script in development, packaged executable in production |

[Electron Vite](../apps/desktop/electron.vite.config.ts) builds the worker entry points. [Electron Builder](../apps/desktop/electron-builder.ts) controls which binaries ship. A successful renderer build alone cannot verify either runtime path.

## Running without Electron

The engine receives [paths, encoder selection and logging](../packages/engine/src/converters/runtime.ts) from its host. The [Electron adapter](../apps/desktop/src/main/ipc/conversion-runtime.ts) resolves app resources. License checks, settings, dialogs and exports stay in Electron.

The [development CLI](../apps/cli/index.ts) runs under Node 22. Vite bundles the CLI and worker dependencies. The image worker loads its WASM file separately. Build it with `pnpm compile:cli` or run `pnpm test:cli` to build and test. For FFmpeg and Pandoc it checks `dist` before PATH. Geospatial work needs the bundled helper or a Python environment with GeoPandas.

```sh
node dist/cli/moonvert.mjs formats
echo '{"outputDirectory":"out","conversions":[{"fileId":"1","sourcePath":"input.json","sourceFormat":"json","targetFormat":"yaml"}]}' | node dist/cli/moonvert.mjs convert
```

On Apple Silicon, `pnpm build:cli` retrieves [verified native dependencies](../CONTRIBUTING.md#native-dependencies) as needed and creates a local helper. Move the entire `dist/standalone` folder together and run `./moonvert formats` or `./moonvert convert` inside it. The helper bundles a verified Node runtime and native ARM64 FFmpeg. The helper is unsigned and intended for local integration testing.

`pnpm test:standalone` rebuilds the helper, copies it outside the checkout and converts a batch with all five engines using only system directories on PATH.

Send one batch per process with unique file IDs. Read newline-delimited JSON progress and results on stdout and diagnostics on stderr. SIGINT cancels the batch. A failed file produces a nonzero exit code while successful files remain available at their returned `tempPath`. The caller owns those outputs.

## Optional executables

The [runtime resolver](../packages/engine/src/converters/runtime.ts) checks office2pdf, Pandoc and the geospatial helper only when a conversion needs them. Development hosts can supply system commands. Standard builds use bundled binaries. [Modular builds](../CONTRIBUTING.md#modular-builds) ship pinned hashes and sizes in `engines.json` and look under `~/Library/Application Support/Moonvert/engines` for `office2pdf/<sha256>/office2pdf`, `pandoc/<sha256>/pandoc` and `geospatial/<sha256>/convert_geo`.

The [packaging script](../scripts/package-engines.cjs) uses the native bundle’s Node runtime to generate identical gzip streams during publishing and app builds. It checks executable hashes against `native.sha256` and derives the GitHub prerelease tag from the hashes and sizes of both binaries and archives. Local builds reuse compressed sizes and hashes when the verified input and Node and zlib versions match. Publishing always regenerates both archives. The app ships these pins in `engines.json`. Desktop code signing covers that file. The standalone CLI relies on the integrity of its installation.

Each process queues consent and installation requests one at a time. After consent, the installer requests the pinned GitHub asset and allows one redirect to GitHub’s release asset host. It checks sizes and SHA-256 hashes of both the download and decompressed file before making it executable.

The first request for each installed engine in a batch checks the executable against the shipped digest. Files that need a missing or invalid engine fail individually. Packaged clients never search PATH for a replacement.

[Engine management](../packages/engine/src/converters/engine-management.ts) tracks the versions installed or used by the desktop and CLI with separate marker directories. After the first successful conversion per client and engine version, cleanup retires other digests claimed by that client. Settings and `engines cleanup` can also reclaim unused versions without installing the current one. Cleanup skips versions claimed by the other client or lacking ownership markers. Each active conversion runs through a temporary hard link so removal can detect in-use binaries. Listing or removing engines cleans up interrupted downloads and temporary links once their owning process exits. Storage totals include retained versions.
