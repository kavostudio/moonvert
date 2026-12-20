# Platform boundaries

The [current architecture](../../docs/architecture.md) still uses Electron to locate resources. During extraction, pass resolved paths and capabilities into the engine. Keep dialogs, clipboard access, window events, licensing and platform-specific discovery in the host.

- For IPC changes, trace [shared channels](../../src/shared/ipc/ipc-config.ts), [preload](../../src/preload/index.ts), the main handler and the renderer caller together.
- Validate worker and subprocess replies at the receiving boundary. The [structured bridge](../../src/main/converters/bridges/worker-based/structured-bridge.ts) checks messages with Zod.
- For workers, check [build entries](../../electron.vite.config.ts), worker paths and WASM lookup. For subprocesses, check [packaged resources](../../electron-builder.ts), executable permissions, paths with spaces and cancellation.
- For a standalone helper, reserve stdout for protocol messages, send diagnostics to stderr and keep output files available after exit. Verify the app can run outside the checkout.
