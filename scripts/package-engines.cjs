const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const { mkdir, readFile, rename, stat, writeFile } = require('node:fs/promises');
const { devNull } = require('node:os');
const { pipeline } = require('node:stream/promises');
const { createGzip } = require('node:zlib');
const files = require('../packages/engine/src/converters/engines.json');

const cache = 'dist/engine-cache.json';
const compressor = `${process.version}-${process.versions.zlib}`;

async function readCache() {
    try {
        const saved = JSON.parse(await readFile(cache, 'utf8'));
        if (saved?.compressor === compressor) return saved.engines;
    } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
}

async function compress(path, destination) {
    const archive = createHash('sha256');
    let downloadSize = 0;
    const gzip = createGzip();
    gzip.on('data', (chunk) => {
        archive.update(chunk);
        downloadSize += chunk.length;
    });
    await pipeline(createReadStream(path), gzip, createWriteStream(destination));
    return { archiveDigest: archive.digest('hex'), downloadSize };
}

async function main() {
    const output = process.argv[2];
    const pins = (await readFile('dist/native.sha256', 'utf8')).split('\n');
    const engines = {};
    // Publishers always regenerate the archives. App builds only need their metadata.
    const cached = output ? await readCache() : undefined;
    if (!output) await mkdir('dist/distribution', { recursive: true });

    for (const [name, { binary: entry }] of Object.entries(files)) {
        const path = `dist/${entry}`;
        const binary = createHash('sha256');
        for await (const chunk of createReadStream(path)) binary.update(chunk);
        const digest = binary.digest('hex');
        if (!pins.includes(`${digest}  ${entry}`)) throw new Error(`Invalid ${name} binary`);
        const size = (await stat(path)).size;
        const previous = cached?.[name];
        const reusable =
            previous?.digest === digest &&
            previous.size === size &&
            /^[a-f0-9]{64}$/.test(previous.archiveDigest) &&
            Number.isSafeInteger(previous.downloadSize) &&
            previous.downloadSize > 0;
        const { archiveDigest, downloadSize } = reusable ? previous : await compress(path, output ? devNull : `dist/distribution/${name}-darwin-arm64.gz`);
        engines[name] = { digest, size, archiveDigest, downloadSize };
    }

    const tag = 'engines-' + createHash('sha256').update(JSON.stringify(engines)).digest('hex');
    await writeFile(`${cache}.${process.pid}`, JSON.stringify({ compressor, engines }));
    await rename(`${cache}.${process.pid}`, cache);
    await writeFile(output || 'dist/distribution/engines.json', JSON.stringify({ tag, engines }));
    if (!output) console.log(tag);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
