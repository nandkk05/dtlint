# Figma Design Token Linter — Research, Gap Analysis & MVP Spec

## Context
The user wants to build a tool that scans React/Vue/CSS codebases for hardcoded hex colors, px values, and generic fonts, and suggests the matching official Figma design token (e.g. `#1A73E8` → `text-brand-blue`). Before designing anything, we need to know what already exists in this space so the MVP targets a real gap rather than re-building a solved problem. This plan is a research + specification deliverable (no existing codebase to modify — this is a greenfield project), so "execution" here means producing the final written report, not writing code.

## 1. Existing tools — findings

| Tool | What it actually is | Relevant to this idea? |
|---|---|---|
| **Mastercard `made-design-tokens-for-vscode`** | Real VS Code extension. Does real-time linting of hardcoded CSS/Sass values and suggests token replacements; has a "Unify Migration" bulk-fix command and Copilot-assisted fixes. | Closest real analog, but **hardcoded to Mastercard's own MADE token set** — not configurable for arbitrary design systems. CSS/Sass only (no JS/TSX/Vue AST awareness). No fuzzy/Delta-E matching described. No CI/CD companion. |
| **`stylelint-declaration-strict-value`** | Stylelint plugin enforcing that specific CSS properties use a variable/function/keyword instead of a raw value. | Enforcement-only, CSS-only, exact-match/allowlist based — no "nearest token" suggestion, no color-distance math, no VS Code UX, no px/spacing awareness beyond what you configure manually. |
| **`figmage`** | CLI that *generates* design tokens as code from a Figma file (Figma → JSON/code), not a linter. | Solves the "export tokens from Figma" half of the pipeline, not the "enforce tokens in app code" half. Complementary, not competing. |
| **Tokens Studio for Figma / Style Dictionary** | Token authoring (Figma plugin) and cross-platform token build pipeline. | These are the *source of truth* generators our tool would consume — not linters of application code. |
| **FigmaLint (Figma plugin)** | AI-assisted plugin that audits Figma *components* (inside Figma) for design-system compliance/accessibility. | Operates on the design file, not the codebase — opposite side of the handoff gap. |
| **`vlint`** | No design-token linter by this name was found on GitHub/npm (search surfaced an unrelated Verilog linter and an HTML/CSS checker). | Likely a misremembered/confused reference — flagging so it isn't assumed to exist when scoping "prior art to differentiate from." |
| Generic ESLint/Stylelint hex-ban rules (`color-no-hex`, custom `no-hardcoded-style-values` rules seen in OSS PRs, e.g. Streamlit) | One-off custom rules teams write themselves. | Prove the pain point is real and commonly hand-rolled, but every instance is bespoke, exact-match, single-repo, and not reusable across companies. |

**Bottom line:** every real, shipping tool falls into one of two buckets — (a) *token generation* from Figma into code, or (b) *exact-match enforcement* that a raw value isn't allowed. Nothing found does **fuzzy nearest-token suggestion using perceptual color math, across React/Vue/CSS, wired into both an IDE and a CI/CD gate, against a config-driven token set.**

## 2. Market gaps this MVP can target
1. **No perceptual "nearest token" suggestion.** Existing tools either ban raw values outright or require an exact string match to a known variable. None compute which token is *closest* to an arbitrary hex the developer typed, so they can't say "this isn't exactly a token, but it's 98% likely you meant `brand-blue-500`."
2. **No Delta-E (CIEDE2000) color-distance matching.** Naive RGB/hex string diffing misjudges perceptual closeness (e.g. two colors can be numerically close in RGB but look very different, or vice versa in LAB space). No competitor uses LAB/Delta-E for this.
3. **No cross-format, cross-framework generality.** Mastercard's tool is CSS/Sass-only and single-design-system. Nothing spans React (JSX inline styles, styled-components/Tailwind classnames, CSS-in-JS), Vue SFCs, and plain CSS/SCSS with one shared matching engine.
4. **No CI/CD enforcement gate paired with the IDE tool.** The IDE extensions that exist don't have a companion CLI that fails a GitHub Action / blocks a PR — enforcement is advisory-only, so drift still ships.
5. **No px/spacing-scale fuzzy matching.** Same gap as colors, but for spacing/sizing tokens (e.g. `17px` → nearest token `space-4` = 16px, flagged with the delta).
6. **No config-driven, BYO-token-set architecture.** Existing tools assume their own token schema; a generic tool needs to ingest any W3C Design Tokens Community Group (DTCG) JSON or Style Dictionary output and match against *that*.

This is the wedge: **a fuzzy-matching, Delta-E-aware, multi-framework linter + autofixer, enforced identically in the editor and in CI, against the team's own token file.**

## 3. MVP Technical Specification

### 3.1 Shared core: `@dtlint/core` (Node/TS library, used by both surfaces)
- **Token ingestion**: parse W3C DTCG JSON and/or Style Dictionary build output into an in-memory index: `{ colors: [{name, hex, lab}], spacing: [{name, px}], fonts: [{name, stack}] }`. Precompute LAB values for every color token once, cache on disk (`.dtlint-cache.json`) keyed by token-file hash.
- **Matchers**:
  - `matchColor(hex) → { token, deltaE, confidence }` using CIEDE2000 against the precomputed LAB index; returns top-N candidates sorted by Delta-E, with a configurable "auto-fixable" threshold (e.g. ΔE < 2) vs. "suggest only" threshold (e.g. ΔE < 10).
  - `matchSpacing(px) → { token, deltaPx, confidence }` nearest value on the spacing scale, exact match preferred, else nearest with delta shown.
  - `matchFont(fontStack) → { token, confidence }` normalizes generic font stacks (`Arial, sans-serif`) against the allowed font tokens; flags any stack not built from token-approved families.
- **Scanners** (source → list of `{file, line, col, rawValue, kind}` findings):
  - CSS/SCSS/LESS: PostCSS AST walk for hex colors, px/rem literals, `font-family` declarations.
  - JS/TS/JSX/TSX: `@babel/parser` + `@babel/traverse` (or `ts-morph` for typed projects) walking template literals (styled-components/Emotion), inline `style={{ }}` objects, and Tailwind arbitrary-value classnames (`bg-[#1A73E8]`) via regex-in-string scanning of className literals.
  - Vue SFCs: `vue-eslint-parser` / `@vue/compiler-sfc` to split `<template>`/`<script>`/`<style>` blocks and re-run the CSS and JS scanners on each.
- **Fix engine**: given a finding + matched token, produce a source-text replacement (string-level for CSS/Tailwind class swaps, `jscodeshift`/`recast`-based AST edit for JS/TS/JSX so formatting is preserved).

### 3.2 VS Code Extension (`dtlint-vscode`)
- Thin wrapper around `@dtlint/core`, run inside a **Language Server** (`vscode-languageserver` + `vscode-languageclient`) so the heavy scanning/matching runs off the UI thread and can be reused later by other editors (Cursor, JetBrains) without rewrite.
- Diagnostics: underline hardcoded values, hover shows nearest token(s) + ΔE / Δpx and a swatch preview (color decorators via `DecorationRenderOptions`).
- Code Actions (quick fixes): "Replace with `token-name`" (single), "Replace all in file", using the fix engine from core.
- Config: reads `dtlint.config.json` (or `.dtlintrc`) at workspace root pointing to the token source file(s) and per-rule thresholds/severity; hot-reloads on token file change (chokidar watch) so IDE stays in sync as Figma-exported tokens update.
- Status bar item showing scan status + count of open violations in the current file.

### 3.3 CLI + GitHub Action (`dtlint` npm package)
- `dtlint scan [paths...]` — runs the same core scanners/matchers over given globs, outputs JSON/SARIF/human-readable table.
- `dtlint fix [paths...]` — applies auto-fixes above the confidence threshold, leaves a summary of "suggested but not auto-applied" findings for manual review.
- `dtlint check` — CI mode: exit code 1 if any violation is at or above configured severity; supports `--max-warnings`, baseline/ignore file for incremental adoption on legacy repos (so a first CI rollout doesn't fail on pre-existing debt).
- **SARIF output** so GitHub can render annotations directly on the PR diff via `github/codeql-action/upload-sarif`, in addition to a first-party composite GitHub Action (`uses: org/dtlint-action@v1`) that wraps `dtlint check` and posts a PR comment summary (grouped by file, with the nearest-token suggestion inline).
- Same `.dtlintrc` config format as the extension, so IDE and CI never disagree on what's a violation.

### 3.4 Config file shape (shared by both surfaces)
```json
{
  "tokens": ["./design-tokens/tokens.json"],
  "rules": {
    "hardcoded-color": { "severity": "error", "autofixDeltaE": 2, "suggestDeltaE": 10 },
    "hardcoded-spacing": { "severity": "warn", "autofixDeltaPx": 0 },
    "generic-font": { "severity": "error" }
  },
  "ignore": ["**/*.stories.tsx", "**/generated/**"]
}
```

### 3.5 Phasing
- **Phase 1 (MVP)**: color matching only, CSS + JSX inline styles, CLI `check`/`scan`, basic VS Code diagnostics (no LSP yet — direct extension activation is fine to ship faster).
- **Phase 2**: spacing + font matchers, Vue support, auto-fix in both surfaces, LSP refactor.
- **Phase 3**: Tailwind arbitrary-value detection, SARIF/GitHub Action polish, baseline/ignore-file incremental adoption, multi-editor LSP reuse.

## 4. Core libraries

| Purpose | Library | Notes |
|---|---|---|
| Perceptual color distance (Delta-E / CIEDE2000) | `culori` (actively maintained, has LAB conversion + `differenceCiede2000`) or `colorjs.io` | Prefer `culori`: tree-shakeable, TS types, active maintenance. `color-diff` / `delta-e` are smaller single-purpose alternatives if a lighter dep is wanted. |
| Color parsing/conversion (hex/rgb/hsl → LAB) | `culori` (covers this already) | Avoids needing a second color library. |
| CSS/SCSS AST parsing | `postcss` + `postcss-scss` | Standard for CSS tooling; used by Stylelint itself. |
| JS/TS/JSX AST parsing | `@babel/parser`, `@babel/traverse`, `@babel/generator` | Handles JSX/TSX including styled-components template literals. |
| Typed-project AST (better for autofix accuracy) | `ts-morph` | Higher-level wrapper over the TypeScript compiler API; easier for safe text-preserving edits than raw `@babel` when project is TS. |
| Codemod-style source rewriting | `jscodeshift` (built on `recast`) | Preserves original formatting when applying autofixes — critical so autofix doesn't reformat whole files. |
| Vue SFC parsing | `@vue/compiler-sfc`, `vue-eslint-parser` | Splits template/script/style blocks for targeted scanning. |
| Token source format | W3C DTCG JSON spec / `style-dictionary` (as a consumed format, not a dependency to reimplement) | Ensures compatibility with Tokens Studio / Figma Variables exports out of the box. |
| VS Code LSP plumbing | `vscode-languageserver`, `vscode-languageclient` | Standard pattern for editor-agnostic reuse later. |
| CLI framework | `commander` or `oclif` | For `dtlint scan/fix/check` command structure. |
| CI annotations | SARIF spec + `github/codeql-action/upload-sarif`, or hand-rolled PR comment via `@actions/github` / `octokit` | SARIF gets native GitHub PR annotations; octokit comment gives more control over formatting/grouping. |

## Verification
This is a research/spec deliverable, not code — "verification" is presenting the report back to the user (as chat response and/or an Artifact) for their review, not running tests. No further tool execution is required once the plan is approved.

## Prerequisite for Ultraplan hand-off
The repo at `/Users/nand/Desktop/hexgaurd` was just initialized (`git init`) and has no commits yet, which Ultraplan's cloud session requires to attach to. Once this plan is approved, create an initial commit (`git add . && git commit -m "initial"`) containing this plan/report content so the cloud session can be created, then retry the Ultraplan hand-off.
