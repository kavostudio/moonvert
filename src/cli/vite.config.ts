import { defineConfig } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
    plugins: [tsconfigPaths({ projects: ['tsconfig.json'] })],
    ssr: { noExternal: true },
    build: {
        ssr: true,
        target: 'node22',
        outDir: 'dist/cli',
        rollupOptions: {
            input: {
                moonvert: 'src/cli/index.ts',
                'workers/magick-worker': 'src/main/workers/magick-worker/magick-worker.ts',
                'workers/structured-worker': 'src/main/workers/structured-worker/structured-worker.ts',
            },
            output: { entryFileNames: '[name].mjs' },
        },
    },
});
