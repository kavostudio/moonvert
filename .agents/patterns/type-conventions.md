# Type conventions

Use strict TypeScript. Derive format types from the [Zod enums](../../src/shared/types/conversion.types.ts). A recognized extension alone does not establish a supported conversion. Check the [allowed pairs](../../src/shared/config/converter-config.ts).

Validate unknown messages at the first receiving boundary. The [structured bridge](../../src/main/converters/bridges/worker-based/structured-bridge.ts) parses worker replies before using them. Apply the same rule to external process output and future CLI input. Static IPC declarations alone provide no runtime validation.

Narrow on the result's success flag before accessing outputs or errors. Model progress variants explicitly and handle cancellation separately from unexpected failure. Avoid casts that hide an unsupported format pair.
