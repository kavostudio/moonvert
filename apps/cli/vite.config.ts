import { createRequire } from 'node:module';
import { defineConfig } from 'vite';

const requireModule = createRequire(import.meta.url);

export default defineConfig({
    ssr: { noExternal: true },
    build: {
        ssr: true,
        target: 'node22',
        outDir: '../../dist/cli',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                moonvert: 'index.ts',
                'workers/magick-worker': requireModule.resolve('@moonvert/engine/workers/magick'),
                'workers/structured-worker': requireModule.resolve('@moonvert/engine/workers/structured'),
            },
            output: { entryFileNames: '[name].mjs' },
        },
    },
});
