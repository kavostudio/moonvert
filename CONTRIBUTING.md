# Contributing to Moonvert

Thank you for your interest in contributing to Moonvert! We welcome contributions from the community.

## 📋 Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Setup](#development-setup)
- [How to Contribute](#how-to-contribute)
- [Pull Request Process](#pull-request-process)
- [Coding Standards](#coding-standards)
- [Project Structure](#project-structure)
- [Adding New Format Support](#adding-new-format-support)

## Code of Conduct

By participating in this project, you agree to maintain a respectful and inclusive environment. Please:

- Be respectful and considerate in all interactions
- Welcome newcomers and help them get started
- Focus on constructive feedback
- Accept responsibility for mistakes and learn from them

## Getting Started

1. **Fork the repository** on GitHub
2. **Clone your fork** locally:
    ```bash
    git clone https://github.com/YOUR-USERNAME/moonvert.git
    cd moonvert
    ```
3. **Add the upstream remote**:
    ```bash
    git remote add upstream https://github.com/kavostudio/moonvert.git
    ```

## Development Setup

Use macOS, [Node 22](.nvmrc) and the [pinned pnpm version](package.json). See the [README](README.md) for build prerequisites.

```bash
test -f .env || cp .env.example .env
# Configure .env before starting the app.
pnpm install --frozen-lockfile
pnpm dev
```

[T3 Code](t3.json) installs dependencies when it creates a worktree. Each checkout needs its own environment and converter binaries. If startup fails, check [environment validation](apps/desktop/src/main/main-env.ts) and confirm the workspace dependencies are installed.

- **Geospatial conversions** use `python3` from PATH. On a fresh checkout, run `pnpm python:setup`, then `source .venv/bin/activate` before starting the app. Use Python 3.12 on Apple Silicon.
- **External tools** for development are installed with `pnpm ensure:binaries`.

### Native dependencies

`pnpm build` and `pnpm build:cli` reuse verified binaries offline. On a fresh checkout, sign in with `gh auth login` so the [installer](scripts/native-bundle.sh) can fetch and verify a matching bundle. Use `BUILD_TYPE=light pnpm build` to skip native tools.

- **Build locally** with `pnpm build:binaries` on Apple Silicon with Xcode Command Line Tools and Rust (CI uses 1.93.0). The [Office build](scripts/build-office2pdf-darwin.sh) compiles the pinned source with its Cargo lockfile. Using a verified bundle requires no Rust toolchain.
- **Refresh an expired bundle** by running the [native workflow](.github/workflows/native-dependencies.yml) on `main` or `release/v2.0.0`.
- **Update dependencies** by checking upstream signatures or checksums before changing [archive pins](scripts/native-sources.lock), [Python wheels](packages/engine/python/requirements.txt) or [AV1 build tools](scripts/ffmpeg-requirements.txt). Node also has an [executable pin](scripts/build-cli-darwin.sh).

CI restores unchanged tools from the latest trusted native archive, verifies its attestation and checksums, then smoke-tests the complete bundle. A missing or unverifiable archive triggers a full build. When adding a source or build input, include it in the affected [tool fingerprints](scripts/native-inputs.sh).

Run `bash scripts/check-native-binaries.sh` to test installed tools. Test VideoToolbox on a physical Mac.

### Modular builds

On Apple Silicon, use `BUILD_TYPE=modular pnpm build:cli` for `dist/standalone-modular` or `BUILD_TYPE=modular pnpm build` for `dist/modular`. Both keep FFmpeg and omit office2pdf, Pandoc and the geospatial helper. Building still requires the full native bundle to pin the optional executables.

In modular builds, Electron asks before downloading a missing engine. The CLI requires `moonvert convert --download-engines < batch.json`. Both reuse verified copies offline. Run `pnpm test:standalone` to test both layouts with a temporary home directory.

Manage downloads in **Settings → Engines** or use `moonvert engines list`, `moonvert engines install pandoc`, `moonvert engines repair pandoc` and `moonvert engines remove pandoc`. Use `moonvert engines cleanup pandoc` to remove unused versions. Use `geospatial` for maps and `office2pdf` for DOCX, PPTX and XLSX to PDF. Both clients share the same files, so removing an engine affects both.

#### Publishing optional engines

After a successful build and attestation on `main` or `release/v2.0.0`, the native workflow [publishes optional engines](.github/workflows/publish-engines.yml) from that run as a GitHub prerelease. Pull requests only build and test. To retry publishing without rebuilding, run **Publish optional engines** manually on either branch once the workflow is on the default branch.

Build the modular app from the same native bundle. For modular builds, `pnpm release:app` checks all engine assets against the pinned sizes and hashes before packaging. For the CLI, run `node scripts/verify-engine-release.cjs dist/standalone-modular/engines.json` before shipping. Rerunning the workflow reuses matching releases and stops on mismatches. Keep older prereleases available for existing installs.

### Image settings

Run `moonvert formats --image-settings` to see which controls each output supports. Add `imageOptions` to an image conversion in a CLI batch, for example `{"resize":{"mode":"fit","width":1600,"height":1200},"encoding":{"mode":"quality","quality":82},"stripMetadata":true,"progressive":true}` for JPEG.

JPEG, PNG and WebP support same-format processing. Resizing preserves proportions and never enlarges the source. Use `width` or `height` with `pixels`, `percentage` with `value` (1–100), or `fit` with both dimensions. JPEG and WebP accept quality from 1 to 100. Use `{"mode":"lossless"}` for WebP lossless encoding or maximum PNG compression. Omit `imageOptions` to keep the default conversion.

For JPEG or WebP, use `"encoding": {"mode":"targetSize","maxBytes":500000}` for a 500 KB limit per image. Moonvert searches quality levels without changing dimensions unless you request a resize. If no tested quality fits, the file fails without exporting an oversized result. Same-format compression can keep the original bytes when they are smaller and no other requested change is needed.

### Video settings

Run `moonvert formats --video-settings` for supported output formats and values. For MP4 or MOV, including same-format conversion, add `"videoOptions": {"quality":"balanced","resolution":720,"frameRate":30,"removeAudio":true}` to a conversion. All fields are optional. Resolution sets a maximum without enlarging smaller clips. Frame rate caps the output at the selected rate. When removing audio is the only change and the format stays the same, Moonvert copies the encoded video stream. Omit settings to use the existing encoder defaults and keep audio.

Use `"videoOptions": {"maxBytes":25000000}` for a 25 MB limit per video. Choose either `quality` or `maxBytes`. Moonvert keeps an unchanged same-format file if it already fits. Otherwise it encodes the full clip with software H.264, checks the file size and retries at a lower bitrate if needed. If the clip cannot fit, conversion fails without exporting an oversized file.

Run `moonvert formats --audio-settings` to see supported bitrates, sample rates and size limits by format. For example, `"audioOptions": {"bitrate":128,"sampleRate":44100,"channels":2}` requests 128 kbps stereo at 44.1 kHz. Use `"maxBytes":5000000` instead of `bitrate` for a 5 MB limit per audio file. Moonvert tries lower bitrates if necessary and fails if the full recording cannot fit. WAV, AIFF and FLAC only offer sample rate and channels.

On macOS, the desktop and CLI builds compile a small Swift helper with the Xcode command line tools. PDF to PDF uses Quartz locally, without Pandoc. Run `moonvert formats --pdf-settings` for presets. Set `"pdfOptions": {"quality":"high"}` or `"pdfOptions": {"maxBytes":5000000}` for a 5 MB ceiling. The default is balanced. Size limits try high, balanced and smallest in order and fail if none fits. A smaller original is kept unchanged. Signed, encrypted and form PDFs are rejected.

PDF inputs also support `png`, `jpg`, `tiff`, `webp`, `heic` and `txt`. Use `"pdfExportOptions": {"dpi":300,"pages":"1, 3-5"}` to select pages in document order. Omit pages for the full document. Image resolution defaults to 144 DPI and also supports 72 and 300 DPI. Multiple selected pages produce one ZIP with numbered images. TXT extracts selectable text only and fails if the entire document has no text layer.

The same `moonvert-native` helper creates a single PDF from an ordered list of PDFs and still images. Use `{"fileId":"report","operation":"mergePdf","sourcePaths":["cover.png","report.pdf"]}` as one entry in `conversions`. A single image is also accepted. A protected or unreadable input fails the whole document. Existing PDF pages are inserted without applying a compression preset.

### Verification

- **Documentation** — Check relative links and run Prettier on edited files with `--check`.
- **Application code** — Run `pnpm typecheck`, `pnpm lint` and `pnpm compile:app`. Exercise the changed flow with `pnpm dev`.
- **Conversions** — Use synthetic files in a temporary directory. Open the output, check the original and try a failure or cancellation.
- **Packaging** — Light builds omit external binaries. After preparing them, run `BUILD_TYPE=standard pnpm build` and test the affected conversion in the packaged app.

Avoid release scripts during verification. `pnpm make:release` can commit, tag and push.

## How to Contribute

### Reporting Bugs

- Use the [Bug Report template](https://github.com/kavostudio/moonvert/issues/new?template=bug_report.yml)
- Include your Moonvert version, macOS version, and chip type
- Provide clear steps to reproduce
- Include any error messages or logs

### Suggesting Features

- Use the [Feature Request template](https://github.com/kavostudio/moonvert/issues/new?template=feature_request.yml)
- Explain the problem your feature would solve
- Consider how it fits with Moonvert's focus on privacy and simplicity

### Requesting New Formats

- Use the [Format Request template](https://github.com/kavostudio/moonvert/issues/new?template=format_request.yml)
- Specify the format extension and type
- Explain your use case

### Contributing Code

1. **Check existing issues** to see if someone is already working on it
2. **Open an issue first** for significant changes to discuss the approach
3. **Choose the PR base**. Use `release/v2.0.0` for 2.0 work and `main` for 1.x fixes. Start a descriptive branch from that base. Keep private tracker identifiers and links out of public branches, commits and PRs.

    For example, with the upstream remote configured:

    ```bash
    git fetch upstream
    git switch -c feat/format-picker upstream/release/v2.0.0 --no-track
    ```

4. **Make your changes** following our coding standards
5. **Test thoroughly** before submitting
6. **Submit a pull request**

## Pull Request Process

1. **Update your fork** with the latest upstream changes:

    ```bash
    git fetch upstream
    git rebase upstream/release/v2.0.0  # use upstream/main for 1.x fixes
    ```

2. **Run the [checks for your change](#verification)** and report any gaps.

3. **Write a clear PR description**:
    - Explain what changes you made and why
    - Reference any related issues (e.g., "Fixes #123")
    - Include screenshots for UI changes

4. **Be responsive** to review feedback

5. **Keep PRs focused** — one feature or fix per PR

## Coding Standards

### TypeScript

- Use TypeScript for all new code
- Enable strict mode
- Prefer explicit types over `any`
- Use `type` for type aliases, `interface` for object shapes

### Formatting & Linting

Use [Biome](https://biomejs.dev/) for linting and [Prettier](https://prettier.io/) for formatting. Check only the files you changed when formatting.

```bash
# Check for issues
pnpm lint

# Replace the example path with your edited files
pnpm exec prettier --check apps/desktop/src/main/index.ts
```

### Naming Conventions

- **Files**: `kebab-case.ts` for everything.
- **Variables/Functions**: `camelCase`
- **Types/Interfaces**: `PascalCase`. Only use types, not TypeScript interfaces.
- **Constants**: `SCREAMING_SNAKE_CASE`

### Commit Messages

Write clear, descriptive commit messages:

```
feat: add AVIF to PNG conversion support
fix: handle files with embedded thumbnails in video conversion
docs: update README with new format list
refactor: simplify FFmpeg argument builder
```

Prefixes:

- `feat:` — New feature
- `fix:` — Bug fix
- `docs:` — Documentation changes
- `refactor:` — Code refactoring
- `test:` — Adding or updating tests
- `chore:` — Maintenance tasks

## Project Structure

Run commands from the repository root. pnpm links the workspaces and Turborepo runs their tasks.

- `apps/desktop` — Electron main process, preload and React UI. `pnpm dev` starts it and `pnpm build` packages it.
- `apps/cli` — Node conversion helper. `pnpm compile:cli` builds the JavaScript and `pnpm build:cli` bundles the native tools.
- `packages/engine` — Conversion rules, converters and workers. Both TypeScript clients bundle its source.
- `packages/engine/python` — Geospatial helper included in the verified native dependencies.

Run `pnpm test:cli` for the fast CLI tests or `pnpm test` on Apple Silicon for the CLI and relocated helper tests.

## Adding New Format Support

### Adding a New Video/Audio Format

1. Update format types in `packages/engine/src/conversion.types.ts`
2. Add preset in `packages/engine/src/converters/bridges/process-based/ffmpeg/ffmpeg-args.ts`
3. Register the format in the appropriate converter

### Adding a New Image Format

1. Update format types in `packages/engine/src/conversion.types.ts`
2. Add conversion logic in the image converter
3. May require ImageMagick WASM updates

### Adding a New Document Format

1. Update format types in `packages/engine/src/conversion.types.ts`
2. Add Pandoc configuration in the document converter

### Adding a New Geospatial Format

1. Update format types in `packages/engine/src/conversion.types.ts`
2. Update Python GeoPandas script in `packages/engine/python/`
3. Register in the geospatial converter

---

## Questions?

- Open a [Discussion](https://github.com/kavostudio/moonvert/discussions) for general questions
- Email us at [support@kavostudio.dev](mailto:support@kavostudio.dev)

Thank you for contributing to Moonvert! 🌙
