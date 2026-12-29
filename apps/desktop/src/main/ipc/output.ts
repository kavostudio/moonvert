import { constants } from 'node:fs';
import type { OutputFile, SelectedFile } from 'shared/ipc/ipc-config';
import { copyFile, link, lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path';
import { z } from 'zod';

export const destination = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('ask') }),
    z.object({ kind: z.literal('original') }),
    z.object({ kind: z.literal('downloads') }),
    z.object({ kind: z.literal('custom'), folder: z.string().refine(isAbsolute) }),
]);

export const fileName = z
    .string()
    .min(1)
    .refine((name) => basename(name) === name && name !== '.' && name !== '..' && !name.includes('\0'));

export function outputFolder(setting: z.infer<typeof destination>, source: string | undefined, downloads: string, staging: string) {
    switch (setting.kind) {
        case 'ask':
            return null;
        case 'downloads':
            return downloads;
        case 'custom':
            return setting.folder;
        case 'original': {
            if (!source || !isAbsolute(source)) return null;
            const path = relative(staging, source);
            return path.startsWith('../') ? dirname(source) : null;
        }
    }
}

export async function copyOutput(source: string, folder: string, name: string) {
    fileName.parse(name);
    const extension = extname(name);
    const stem = basename(name, extension);
    for (let i = 0; ; i++) {
        const path = join(folder, i ? `${stem} (${i})${extension}` : name);
        try {
            await copyFile(source, path, constants.COPYFILE_EXCL);
            return path;
        } catch (error) {
            if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
        }
    }
}

// Converters derive names from the input path. Link each result under its display name
// on the same volume so even large videos and duplicate names can be reused immediately.
export async function reuseOutputs(staging: string, files: OutputFile[]): Promise<SelectedFile[]> {
    const directory = await mkdtemp(join(staging, 'continue-'));
    const inputs: SelectedFile[] = [];
    try {
        for (const file of files) {
            const info = await lstat(file.tempPath);
            if (!info.isFile()) throw new Error('Expected a regular output file.');
            const folder = join(directory, String(inputs.length));
            await mkdir(folder);
            const path = join(folder, file.suggestedFileName);
            await link(file.tempPath, path);
            inputs.push({ path, name: file.suggestedFileName, size: info.size, originalPath: file.sourcePath });
        }
        return inputs;
    } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
    }
}
