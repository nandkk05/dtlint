# Changelog

All notable changes to this project are documented here. The project follows
[semver](https://semver.org); pre-1.0 minor versions may contain breaking changes.

## 0.2.0 — 2026-07-08

### Added
- **Vue SFC support**: `.vue` files are parsed with `@vue/compiler-sfc`; `<style>`
  blocks, `<script>` blocks, `<template>` inline `style=""` attributes and Tailwind
  classes in `class=""` are all scanned with exact source offsets.
- **Tailwind arbitrary-value detection**: `bg-[#1A73E8]`, `p-[17px]` in JSX
  `className` and Vue `class` attributes. Suggested, never auto-rewritten.
- **SARIF output**: `dtlint scan --format sarif --output dtlint.sarif` for GitHub
  code-scanning upload (inline PR annotations).
- **Baseline for incremental adoption**: `dtlint baseline` snapshots existing debt
  into `.dtlint-baseline.json`; `scan`/`check` then report only new violations.
  Line-number-independent fingerprints; `--no-baseline` to bypass.
- **Language Server** (`@dtlint/language-server`): the linter as a standalone LSP
  server (stdio) usable from Neovim, JetBrains, or any LSP client. Supports
  diagnostics, quick fixes, `source.fixAll`, and token-file hot reload.
- **VS Code extension rewritten as an LSP client**, bundled with esbuild so the
  packaged `.vsix` is self-contained (`vsce package` ready).
- **Release automation**: tag-triggered workflow publishing npm packages and
  packaging/publishing the extension; reusable composite GitHub Action
  (`uses: nandkk05/dtlint@v1`).
- MIT license, contribution guide, publishing guide.

## 0.1.0 — 2026-07-08

Initial MVP.

- `@dtlint/core`: DTCG / Style Dictionary token ingestion with alias resolution;
  CIEDE2000 (Delta-E) perceptual color matching via culori; spacing and font
  matchers; postcss CSS/SCSS/LESS scanner; babel JS/TS/JSX scanner (inline style
  objects, color attributes, styled-components/emotion tagged templates);
  span-precise autofix engine.
- `dtlint` CLI: `scan` (human/JSON), `check` (CI exit codes, `--max-warnings`),
  `fix` (`--dry-run`).
- VS Code extension: live diagnostics, quick-fix code actions, fix-all command,
  status bar counter.
