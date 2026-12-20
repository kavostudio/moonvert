import { app } from 'electron';
import { join } from 'node:path';
import type { ConversionRuntime } from '@moonvert/engine/runtime';
import { logDebug } from 'main/utils/debug-logger';
import { config } from 'shared/config/app-config';

export function electronConversionRuntime(): ConversionRuntime {
    const root = app.getAppPath();
    const dev = process.env.NODE_ENV === 'development';
    const binary = (name: string) => (dev ? join(root, '../../dist', name, 'darwin-arm64', name) : join(process.resourcesPath, name, name));

    return {
        outputDirectory: join(app.getPath('temp'), config.tempFolders.fileDropsTempFolder),
        workerDirectory: join(root, dev ? 'node_modules/.dev/main/workers' : 'main/workers'),
        ffmpegPath: binary('ffmpeg'),
        pandocPath: binary('pandoc'),
        pythonPath: dev ? 'python3' : join(process.resourcesPath, 'python', 'convert_geo'),
        scriptPath: dev ? join(root, '../../packages/engine/python/convert_geo.py') : null,
        videoEncoder: process.platform === 'darwin' ? 'videotoolbox' : 'software',
        logDebug,
    };
}
