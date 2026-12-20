# Conversion engine

Start with the [registry](../../src/main/converters/index.ts). When adding support, check the [format rules](../../src/shared/config/converter-config.ts), [display metadata](../../src/shared/config/format-metadata.ts) and actual encoder together. Advertise only pairs the engine can produce.

Follow a [structured conversion](../../src/main/converters/structured/structured-converter.ts) from request to bridge to result. Preserve the file ID and abort signal. Use the [base helpers](../../src/main/converters/base/base-converter.ts) for progress and temporary paths. Keep export separate so a failed job cannot overwrite an original.

When changing [batch execution](../../src/main/ipc/conversion-handler.ts), preserve concurrency limits and unregister jobs on every exit. Check denied batches, mixed results and all-failed batches. Usage increments once per batch with at least one success.
