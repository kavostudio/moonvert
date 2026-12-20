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

[T3 Code](t3.json) installs dependencies when it creates a worktree. Each checkout needs its own environment and converter binaries. If startup fails, check [environment validation](src/main/main-env.ts) and confirm install scripts ran.

- **Geospatial conversions** use `python3` from PATH. On a fresh checkout, run `pnpm python:setup`, then `source .venv/bin/activate` before starting the app. Use Python 3.12 on Apple Silicon.
- **External tools** for development are installed with `pnpm ensure:binaries`.

### Native dependencies

`pnpm build` and `pnpm build:cli` check the installed binaries against a local manifest. App-only changes reuse them offline. For a fresh install, sign in with `gh auth login`. The [installer](scripts/native-bundle.sh) looks up a bundle matching the native build inputs. It verifies the upstream workflow, branch and commit using GitHub attestations before extracting the archive, then checks each file before installation. `BUILD_TYPE=light pnpm build` skips native dependencies.

If the artifact is missing or expired, or you want to build from source, run `pnpm build:binaries` on Apple Silicon with Xcode Command Line Tools. The build verifies [archive hashes](scripts/native-sources.lock), compiles FFmpeg with static codecs, installs Node and Pandoc and packages the Python helper. Wheels are locked for [the helper](src/python/requirements.txt) and [the AV1 decoder build](scripts/ffmpeg-requirements.txt). Run `bash scripts/check-native-binaries.sh` to retest the executables.

The [native workflow](.github/workflows/native-dependencies.yml) tests pull requests. Pushes to main and release branches that change native inputs also publish an archive. A separate job attests it without release credentials. To refresh an expired artifact, dispatch the workflow on main or release/v2.0.0. [Dependabot](.github/dependabot.yml) groups GitHub Actions updates weekly.

When updating a dependency, verify the upstream checksum or signature before changing its pin. For Node, also update the executable hash in [the CLI build](scripts/build-cli-darwin.sh). Test VideoToolbox on a physical Mac.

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
pnpm exec prettier --check src/main/index.ts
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

```
moonvert/
├── src/
│   ├── main/           # Electron main process
│   │   ├── converters/ # Conversion logic (bridges to FFmpeg, ImageMagick, etc.)
│   │   └── ...
│   ├── renderer/       # React frontend
│   ├── preload/        # Electron preload scripts
│   ├── shared/         # Shared types and utilities
│   ├── python/         # Python scripts for geospatial conversion
│   └── resources/      # App resources (icons, etc.)
├── scripts/            # Build scripts for binaries
├── assets/             # App icons and images
└── docs/               # Documentation
```

### Key Directories

- **`src/main/converters/`** — Where conversion logic lives. Each format category has its own converter.
- **`src/main/converters/bridges/`** — Bridges to external tools (FFmpeg, Pandoc, Python/GeoPandas)
- **`src/renderer/`** — React UI components
- **`src/shared/types/`** — Shared TypeScript types

## Adding New Format Support

### Adding a New Video/Audio Format

1. Update format types in `src/shared/types/conversion.types.ts`
2. Add preset in `src/main/converters/bridges/process-based/ffmpeg/ffmpeg-args.ts`
3. Register the format in the appropriate converter

### Adding a New Image Format

1. Update format types in `src/shared/types/conversion.types.ts`
2. Add conversion logic in the image converter
3. May require ImageMagick WASM updates

### Adding a New Document Format

1. Update format types in `src/shared/types/conversion.types.ts`
2. Add Pandoc configuration in the document converter

### Adding a New Geospatial Format

1. Update format types in `src/shared/types/conversion.types.ts`
2. Update Python GeoPandas script in `src/python/`
3. Register in the geospatial converter

---

## Questions?

- Open a [Discussion](https://github.com/kavostudio/moonvert/discussions) for general questions
- Email us at [support@kavostudio.dev](mailto:support@kavostudio.dev)

Thank you for contributing to Moonvert! 🌙
