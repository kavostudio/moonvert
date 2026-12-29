/** biome-ignore-all lint/suspicious/noTemplateCurlyInString: <> */
import { execFileSync } from 'node:child_process';
import type { Configuration } from 'electron-builder';

import { author as _author, displayName, main, name, resources, version } from './package.json';

import { getDevFolder } from './src/lib/electron-app/release/utils/path';
import { AUDIO_FORMATS, DOCUMENT_FORMATS, EBOOK_FORMATS, GEO_FORMATS, IMAGE_FORMATS, STRUCTURED_FORMATS, VIDEO_FORMATS } from '@moonvert/engine/formats';
import { config } from 'dotenv';

config({ path: '../../.env' });

const authorSlug = _author.slug;
const currentYear = new Date().getFullYear();
const appId = `dev.${authorSlug}.${name}`.toLowerCase();

const buildType = process.env.BUILD_TYPE === 'light' || process.env.BUILD_TYPE === 'modular' ? process.env.BUILD_TYPE : 'standard';

const ffmpeg = { from: '../../dist/ffmpeg/darwin-${arch}/ffmpeg', to: 'ffmpeg/ffmpeg' };
const resourcesByBuild = {
    light: [],
    modular: [ffmpeg, { from: '../../dist/engines.json', to: 'engines.json' }],
    standard: [
        ffmpeg,
        { from: '../../dist/office2pdf/darwin-${arch}/office2pdf', to: 'office2pdf/office2pdf' },
        { from: '../../dist/pandoc/darwin-${arch}/pandoc', to: 'pandoc/pandoc' },
        { from: '../../dist/python/darwin/convert_geo', to: 'python/convert_geo' },
    ],
};

const s3Bucket = process.env.S3_BUCKET;
const s3Endpoint = process.env.S3_ENDPOINT;

console.log(`Building ${buildType} build`);

export default {
    appId,
    productName: displayName,
    beforePack() {
        if (buildType !== 'light') execFileSync('bash', ['../../scripts/native-bundle.sh'], { stdio: 'inherit' });
        if (buildType === 'modular') {
            const node = 'dist/node/darwin-arm64/node';
            const options = { cwd: '../..', stdio: 'inherit' } as const;
            execFileSync(node, ['scripts/package-engines.cjs', 'dist/engines.json'], options);
            if (process.env.npm_lifecycle_event === 'release:app') execFileSync(node, ['scripts/verify-engine-release.cjs', 'dist/engines.json'], options);
        }
    },
    copyright: `Copyright © ${currentYear} — ${_author.name}`,

    publish: [
        {
            provider: 's3',
            bucket: s3Bucket!,
            region: 'auto',
            endpoint: s3Endpoint,
            acl: 'private',
        },
    ],

    directories: {
        app: getDevFolder(main),
        output: buildType === 'modular' ? '../../dist/modular' : `../../dist/v${version}`,
    },

    compression: 'maximum',
    concurrency: {
        jobs: 3,
    },

    // dmg: {
    //     sign: true,
    //     title: 'Moonvert Installer',
    //     icon: `${resources}/build/icons/icon.icns`,
    //     iconSize: 80,
    //     format: 'UDBZ',
    //     contents: [
    //         {
    //             x: 130,
    //             y: 220,
    //             type: 'file',
    //         },
    //         {
    //             x: 410,
    //             y: 220,
    //             type: 'link',
    //             path: '/Applications',
    //         },
    //     ],
    //     window: {
    //         width: 540,
    //         height: 380,
    //     },
    // },

    mac: {
        artifactName: `${name}-v\${version}-\${os}-\${arch}.\${ext}`,
        icon: `${resources}/build/icons/icon.icns`,
        category: 'public.app-category.utilities',
        hardenedRuntime: true,
        gatekeeperAssess: false,
        entitlements: `${resources}/build/entitlements.mac.plist`,
        entitlementsInherit: `${resources}/build/entitlements.mac.inherit.plist`,
        notarize: true,
        fileAssociations: [
            {
                ext: [...IMAGE_FORMATS],
                name: 'Image Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...GEO_FORMATS],
                name: 'Geospatial Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...DOCUMENT_FORMATS],
                name: 'Document Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...EBOOK_FORMATS],
                name: 'Ebook Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...VIDEO_FORMATS],
                name: 'Video Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...AUDIO_FORMATS],
                name: 'Audio Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
            {
                ext: [...STRUCTURED_FORMATS],
                name: 'Structured Data Files',
                role: 'Editor',
                icon: `${resources}/build/icons/icon.icns`,
            },
        ],
        target:
            buildType === 'light'
                ? [{ target: 'zip', arch: ['arm64'] }]
                : [
                      { target: 'dmg', arch: ['arm64'] },
                      { target: 'zip', arch: ['arm64'] },
                      { target: 'dir', arch: ['arm64'] },
                  ],
        compression: 'maximum',
        asarUnpack: ['**/*.node'],
        asar: true,
        extraResources: [
            ...resourcesByBuild[buildType],
            { from: '../../licenses/office2pdf.txt', to: 'licenses/office2pdf.txt' },
            { from: '../../dist/moonvert-native/darwin-${arch}/moonvert-native', to: 'moonvert-native/moonvert-native' },
        ],
    },
} satisfies Configuration;
