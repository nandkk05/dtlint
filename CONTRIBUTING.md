# Contributing to dtlint

Thanks for your interest! dtlint is an open-source design token linter; issues and PRs
are welcome.

## Development setup

```bash
git clone https://github.com/nandkk05/dtlint.git
cd dtlint
npm install
npm run build     # builds core → language-server → cli → vscode, in that order
npm test          # vitest suite
```

Requires Node ≥ 18. The repo is an npm-workspaces monorepo — always run `npm install`
from the root, never inside a package.

## Project layout

```
packages/core/             the engine — everything testable lives here
  src/tokens.ts            DTCG / Style Dictionary ingestion, alias resolution
  src/match.ts             CIEDE2000 color matcher, spacing/font matchers
  src/scan/css.ts          postcss-based CSS/SCSS/LESS scanner
  src/scan/jsx.ts          babel-based JS/TS/JSX scanner (style objects, styled-components, Tailwind)
  src/scan/vue.ts          @vue/compiler-sfc scanner (template/script/style blocks)
  src/fix.ts               span-precise autofix engine
  src/sarif.ts             SARIF 2.1.0 formatter
  src/baseline.ts          incremental-adoption baseline
packages/cli/              `dtlint` command (commander)
packages/language-server/  LSP server over core
packages/vscode/           LSP client, bundled with esbuild for the Marketplace
examples/sample-app/       fixture with intentional violations (used by CI and docs)
```

## Making changes

1. **Fork and branch** from `main` (`feature/...` or `fix/...`).
2. **Add a test** in `packages/core/test/` for any behavior change. Scanner tests
   should assert offsets slice the source exactly:
   `expect(src.slice(f.start, f.end)).toBe(f.rawValue)` — this is what keeps
   autofix corruption-free.
3. **Run the suite**: `npm run build && npm test`.
4. **Try it end-to-end** against the fixture: `npm run lint:self`.
5. Open a PR. CI runs build + tests + a live scan of the fixture app.

## Testing the VS Code extension locally

```bash
npm run build
code packages/vscode   # then press F5 → Extension Development Host
```

Open `examples/sample-app/` in the dev host window; diagnostics should appear in
`styles.css`, `Button.tsx`, and `Card.vue`.

## Conventions

- TypeScript strict mode; keep `@dtlint/core` free of editor/CLI dependencies —
  it must stay usable from any surface.
- New findings must carry precise `start`/`end` offsets into the original source.
- Matchers return candidates; **policy (thresholds, severity) lives in config**,
  not in matcher code.

## Reporting bugs

Open an issue with: a minimal source snippet, your `.dtlintrc.json`, the token JSON
(or a reduced version), expected vs. actual output of `dtlint scan --format json`.
