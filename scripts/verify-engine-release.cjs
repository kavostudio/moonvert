const { readFile } = require('node:fs/promises');
const { setTimeout: delay } = require('node:timers/promises');

async function main() {
    const { tag, engines } = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const url = `https://api.github.com/repos/kavostudio/moonvert/releases/tags/${encodeURIComponent(tag)}`;
    const loadRelease = () => fetch(url, { signal: AbortSignal.timeout(30000) });
    let response = await loadRelease();
    // GitHub can return 404 briefly after creating a release.
    if (process.argv[3] === '--wait-for-release') {
        for (const seconds of [2, 4, 8, 16, 30]) {
            if (response.status !== 404) break;
            await response.body?.cancel();
            console.error(`Release ${tag} is not visible yet. Retrying in ${seconds}s.`);
            await delay(seconds * 1000);
            response = await loadRelease();
        }
    }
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
