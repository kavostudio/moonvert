# Conversion engine

The [Zod enums](../../packages/engine/src/conversion.types.ts) define recognized formats. To add a conversion, check the [allowed pairs](../../packages/engine/src/converter-config.ts), [registry](../../packages/engine/src/converters/index.ts), [display metadata](../../apps/desktop/src/shared/config/format-metadata.ts) and actual encoder together.

Follow a [structured conversion](../../packages/engine/src/converters/structured/structured-converter.ts) from request to bridge to result. Preserve the file ID and abort signal. Use the [base helpers](../../packages/engine/src/converters/base/base-converter.ts) for progress and temporary paths. Keep export separate so a failed job cannot overwrite an original.

When changing [batch execution](../../packages/engine/src/converters/conversion-manager.ts), preserve concurrency limits and release batch controllers on every exit. Check denied batches, mixed results and all-failed batches. Usage increments once per batch with at least one success.
