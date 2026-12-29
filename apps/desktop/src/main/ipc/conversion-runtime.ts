import { app, dialog } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createEngines, resolveEngineStorage, type ConversionRuntime } from '@moonvert/engine/runtime';
import { logDebug } from 'main/utils/debug-logger';
import { config } from 'shared/config/app-config';

export function engineStorage() {
    if (process.env.NODE_ENV === 'development') return null;
    const storage = resolveEngineStorage(process.resourcesPath, app.getPath('appData'));
    return existsSync(storage.manifest) ? storage : null;
}

export function electronConversionRuntime(): ConversionRuntime {
    const root = app.getAppPath();
    const dev = process.env.NODE_ENV === 'development';
    const binary = (name: string) => (dev ? join(root, '../../dist', name, 'darwin-arm64', name) : join(process.resourcesPath, name, name));

    const storage = engineStorage();

    return {
        outputDirectory: join(app.getPath('temp'), config.tempFolders.fileDropsTempFolder),
        workerDirectory: join(root, dev ? 'node_modules/.dev/main/workers' : 'main/workers'),
        nativeHelperPath: process.platform === 'darwin' ? binary('moonvert-native') : undefined,
        ffmpegPath: binary('ffmpeg'),
        engines: storage
            ? createEngines({
                  ...storage,
                  client: 'desktop',
                  logDebug,
                  async consent(label, bytes) {
                      const { response } = await dialog.showMessageBox({
                          type: 'question',
                          message: `Download the ${label} engine?`,
                          detail: `This conversion needs a ${(bytes / 1e6).toFixed(1)} MB download. Your files stay on this Mac. The engine will work offline afterwards.`,
                          buttons: ['Download & Convert', 'Cancel'],
                          defaultId: 0,
                          cancelId: 1,
                      });
                      return response === 0;
                  },
              })
            : createEngines({
                  office2pdf: { kind: 'bundled', path: binary('office2pdf') },
                  pandoc: { kind: 'bundled', path: binary('pandoc') },
                  geospatial: dev ? { kind: 'system', command: 'python3' } : { kind: 'bundled', path: join(process.resourcesPath, 'python', 'convert_geo') },
              }),
        scriptPath: dev ? join(root, '../../packages/engine/python/convert_geo.py') : null,
        videoEncoder: process.platform === 'darwin' ? 'videotoolbox' : 'software',
        logDebug,
    };
}
