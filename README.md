# dtlint — Design Token Linter

Scans React / Vue / CSS codebases for hardcoded hex colors, px measurements, and generic
font stacks, and suggests the nearest official design token — using perceptual
**CIEDE2000 (Delta-E)** color matching rather than exact string comparison.

```
src/styles.css
  3:10   error  #1a73e8 (color) → use color-brand-blue [ΔE 0] (auto-fixable)
  6:28   error  #3b82f6 (border-bottom) → use color-brand-blue [ΔE 5.66]
  12:11  warn   17px (margin) → use space-4 [Δ 1px]
  16:16  error  Arial, sans-serif (font-family) → use font-body
```

## Packages

| Package | What it is |
|---|---|
| `@dtlint/core` | Shared engine: DTCG/Style Dictionary token ingestion, Delta-E fuzzy matching, CSS/SCSS + JS/TSX scanners, span-precise fix engine |
| `dtlint` | CLI: `scan` (report), `check` (CI gate, exit 1 on violations), `fix` (apply auto-fixes) |
| `dtlint-vscode` | VS Code extension: real-time diagnostics, quick-fix code actions, fix-all command, token-file hot reload |

## Quick start

```bash
npm install && npm run build
node packages/cli/dist/index.js scan examples/sample-app/src \
  --config examples/sample-app/.dtlintrc.json
```

## Configuration (`.dtlintrc.json`)

```json
{
  "tokens": ["./design-tokens/tokens.json"],
  "rules": {
    "hardcoded-color":   { "severity": "error", "autofixDeltaE": 2, "suggestDeltaE": 10 },
    "hardcoded-spacing": { "severity": "warn",  "autofixDeltaPx": 0, "suggestDeltaPx": 4 },
    "generic-font":      { "severity": "error" }
  },
  "ignore": ["**/*.stories.tsx", "**/generated/**"]
}
```

- **Tokens** are W3C DTCG JSON (`$value`/`$type`, alias references) or legacy
  Style Dictionary (`value`/`type`). Export from Figma via Tokens Studio or figmage.
- **`autofixDeltaE`** — matches at or below this perceptual distance are safe to
  auto-fix (`dtlint fix` / quick fix marked preferred).
- **`suggestDeltaE`** — matches beyond autofix but within this bound are suggested
  for manual review; anything farther is flagged as needing a design decision.

## What gets scanned

- **CSS/SCSS/LESS** — hex/rgb()/hsl() literals, px on spacing properties, `font-family`
- **JS/TS/JSX/TSX** — `style={{ }}` objects (string *and* numeric px values),
  color-valued attributes (`fill="#d93025"`), `styled.*` / `css` tagged templates
- **Vue** — style blocks (full SFC support planned for Phase 2)

## CI usage

See `examples/github-action/dtlint.yml`. `dtlint check` exits 1 when error-severity
violations exist (or warnings exceed `--max-warnings`), blocking the PR.

## Development

```bash
npm run build   # compile all packages (core → cli → vscode)
npm test        # vitest suite
```
