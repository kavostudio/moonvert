const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const { mkdir, readFile, stat, writeFile } = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { createGzip } = require('node:zlib');

const files = { pandoc: 'pandoc/darwin-arm64/pandoc', geospatial: 'python/darwin/convert_geo' };

async function main() {
    const output = process.argv[2];
    const pins = (await readFile('dist/native.sha256', 'utf8')).split('\n');
    const engines = {};
    if (!output) await mkdir('dist/distribution', { recursive: true });

    for (const [name, entry] of Object.entries(files)) {
        const path = `dist/${entry}`;
        const binary = createHash('sha256');
        const archive = createHash('sha256');
        let downloadSize = 0;
        const input = createReadStream(path);
        const gzip = createGzip();
        input.on('data', (chunk) => binary.update(chunk));
        gzip.on('data', (chunk) => {
            archive.update(chunk);
            downloadSize += chunk.length;
        });
        // Only the publisher needs to keep the compressed bytes.
        await pipeline(input, gzip, createWriteStream(output ? '/dev/null' : `dist/distribution/${name}-darwin-arm64.gz`));
        const digest = binary.digest('hex');
        if (!pins.includes(`${digest}  ${entry}`)) throw new Error(`Invalid ${name} binary`);
        engines[name] = { digest, size: (await stat(path)).size, archiveDigest: archive.digest('hex'), downloadSize };
    }

    const tag = 'engines-' + createHash('sha256').update(JSON.stringify(engines)).digest('hex');
    if (output) await writeFile(output, JSON.stringify({ tag, engines }));
    else console.log(tag);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
