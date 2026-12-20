export type ConversionRuntime = {
    outputDirectory: string;
    workerDirectory: string;
    ffmpegPath: string;
    pandocPath: string;
    pythonPath: string;
    scriptPath: string | null;
    videoEncoder: 'videotoolbox' | 'software';
    logDebug: (message: string, meta?: Record<string, unknown>) => void;
};
