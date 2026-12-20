# Platform boundaries

Pass resolved paths and capabilities into the [engine](../../docs/architecture.md) through the host runtime. Keep dialogs, clipboard access, window events, licensing and platform-specific discovery in the host.

- For IPC changes, trace [shared channels](../../apps/desktop/src/shared/ipc/ipc-config.ts), [preload](../../apps/desktop/src/preload/index.ts), the main handler and the renderer caller together.
- Validate worker and subprocess replies at the receiving boundary. The [structured bridge](../../packages/engine/src/converters/bridges/worker-based/structured-bridge.ts) checks messages with Zod.
- For workers, check [build entries](../../apps/desktop/electron.vite.config.ts), worker paths and WASM lookup. For subprocesses, check [packaged resources](../../apps/desktop/electron-builder.ts), executable permissions, paths with spaces and cancellation.
- For a standalone helper, reserve stdout for protocol messages, send diagnostics to stderr and keep output files available after exit. Verify the app can run outside the checkout.
