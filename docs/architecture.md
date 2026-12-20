# Moonvert architecture

## How 1.x converts a file

1. [Electron startup](../src/main/index.ts) handles Finder opens, creates the window, registers IPC handlers and coordinates cleanup. The [file handler](../src/main/ipc/file-handler.ts) handles dialogs, temporary files, export and clipboard operations.
2. The [renderer model](../src/renderer/routes/main/model.ts) tracks the queue with Effector and builds requests. [Format rules](../src/shared/config/converter-config.ts) determine allowed conversions. [Conversion types](../src/shared/types/conversion.types.ts) describe requests, progress and results.
3. The [preload bridge](../src/preload/conversion.ts) sends requests over [Electron IPC](../src/shared/ipc/ipc-config.ts). The [batch handler](../src/main/ipc/conversion-handler.ts) checks licensing, limits parallel work, forwards progress and counts a batch once if at least one conversion succeeds.
4. The [converter registry](../src/main/converters/index.ts) selects a converter. The [conversion manager](../src/main/converters/conversion-manager.ts) tracks abort controllers and stops new work during cancellation.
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

## Planned boundary

The proposed design keeps the Electron IPC bridge and lets Electron call the TypeScript engine directly. The Swift prototype starts a local CLI helper on demand and speaks JSON over pipes.

The engine owns conversion rules, scheduling, progress, cancellation and results. Each host supplies runtime paths, platform capabilities and application policy. The Electron host retains [license storage and notifications](../src/main/services/license-service.ts), dialogs and updates. The helper must make output ownership explicit so exiting cannot delete a result before the client saves it.
