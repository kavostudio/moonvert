import { createRequire } from 'node:module';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { codeInspectorPlugin } from 'code-inspector-plugin';
import { resolve, normalize, dirname } from 'node:path';
import tailwindcss from '@tailwindcss/vite';

import injectProcessEnvPlugin from 'rollup-plugin-inject-process-env';
import tsconfigPathsPlugin from 'vite-tsconfig-paths';
import reactPlugin from '@vitejs/plugin-react';

import { settings } from './src/lib/electron-router-dom';
import { main, resources } from './package.json';

const envDir = resolve('../..');
const [nodeModules, devFolder] = normalize(dirname(main)).split(/\/|\\/g);
const devPath = [nodeModules, devFolder].join('/');

const tsconfigPaths = tsconfigPathsPlugin({
    projects: [resolve('tsconfig.json')],
});

const requireModule = createRequire(import.meta.url);

export default defineConfig({
    main: {
        envDir,
        mode: 'es2022',
        plugins: [tsconfigPaths, externalizeDepsPlugin()],

        build: {
            rollupOptions: {
                input: {
                    index: resolve('src/main/index.ts'),
                    'workers/magick-worker': requireModule.resolve('@moonvert/engine/workers/magick'),
                    'workers/structured-worker': requireModule.resolve('@moonvert/engine/workers/structured'),
                },

                output: {
                    dir: resolve(devPath, 'main'),
                    format: 'es',
                },
            },
        },
    },

    preload: {
        envDir,
        mode: 'es2022',
        plugins: [tsconfigPaths, externalizeDepsPlugin()],

        build: {
            rollupOptions: {
                output: {
                    dir: resolve(devPath, 'preload'),
                },
            },
        },
    },

    renderer: {
        envDir,
        define: {
            'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV),
            'process.platform': JSON.stringify(process.platform),
        },

        server: {
            port: settings.port,
        },

        plugins: [
            tsconfigPaths,
            tailwindcss(),
            codeInspectorPlugin({
                bundler: 'vite',
                hotKeys: ['altKey'],
                hideConsole: true,
            }),
            reactPlugin(),
        ],

        publicDir: resolve(resources, 'public'),

        build: {
            outDir: resolve(devPath, 'renderer'),

            rollupOptions: {
                plugins: [
                    injectProcessEnvPlugin({
                        NODE_ENV: 'production',
                        platform: process.platform,
                    }),
                ],

                input: {
                    index: resolve('src/renderer/index.html'),
                },

                output: {
                    dir: resolve(devPath, 'renderer'),
                },
            },
        },
    },
});
