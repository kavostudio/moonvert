const { readFile } = require('node:fs/promises');

async function main() {
    const { tag, engines } = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const response = await fetch(`https://api.github.com/repos/kavostudio/moonvert/releases/tags/${encodeURIComponent(tag)}`, {
        signal: AbortSignal.timeout(30000),
    });
    if (response.status === 404 && process.argv[3] === '--allow-missing') {
        console.log('missing');
        return;
    }
    if (!response.ok) throw new Error(`Cannot verify engine release ${tag} (HTTP ${response.status})`);
    const release = await response.json();
    if (release.draft || release.tag_name !== tag) throw new Error(`Expected published engine release ${tag}`);
    for (const [name, pin] of Object.entries(engines)) {
        const filename = `${name}-darwin-arm64.gz`;
        const asset = release.assets.find((item) => item.name === filename);
        if (asset?.state !== 'uploaded' || asset.size !== pin.downloadSize || asset.digest !== 'sha256:' + pin.archiveDigest) {
            throw new Error(`Missing or mismatched ${filename} on ${tag}`);
        }
    }
    console.log(`Verified ${tag}`);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
