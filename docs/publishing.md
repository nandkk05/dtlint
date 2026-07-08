# Publishing guide

How to release dtlint to npm and the VS Code Marketplace. One-time setup first,
then the per-release process (which is mostly automated).

## One-time setup

### npm

1. Create an account at [npmjs.com](https://www.npmjs.com/signup) and enable 2FA.
2. Create the `@dtlint` organization (Profile → Add Organization → name `dtlint`,
   free/public tier) — required for the `@dtlint/core` and `@dtlint/language-server`
   scoped packages. The unscoped `dtlint` CLI name needs no org.
3. Create an **automation token**: Profile → Access Tokens → Generate New Token →
   *Automation* (bypasses 2FA for CI publishing).
4. Add it to the GitHub repo: Settings → Secrets and variables → Actions →
   New repository secret → name `NPM_TOKEN`.

### VS Code Marketplace

1. Create (or sign into) a Microsoft account and go to
   [Azure DevOps](https://dev.azure.com) — create any organization if prompted
   (its name doesn't matter; it only hosts the token).
2. Create a **Personal Access Token**: User settings → Personal access tokens →
   New Token → Organization: *All accessible organizations* → Scopes: *Custom
   defined* → **Marketplace → Manage**. Copy it immediately.
3. Create a publisher at
   [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage)
   — e.g. ID `nandkk05`. Then update `"publisher"` in `packages/vscode/package.json`
   to match (it currently says `dtlint` as a placeholder).
4. Add the PAT to GitHub secrets as `VSCE_PAT`.
5. Verify locally: `npx vsce login <publisher-id>` (paste the PAT).

## Per-release process (automated)

The `release` workflow (`.github/workflows/release.yml`) does everything on tag push:

```bash
# 1. bump versions (all four package.json files share one version)
npm version 0.3.0 --workspaces --include-workspace-root --no-git-tag-version

# 2. update CHANGELOG.md, commit, tag, push
git add -A && git commit -m "Release v0.3.0"
git tag v0.3.0
git push origin main --tags
```

The workflow then: builds, runs the test suite, publishes `@dtlint/core`,
`@dtlint/language-server`, and `dtlint` to npm, packages the extension into a
`.vsix`, publishes it to the Marketplace (if `VSCE_PAT` is set), and attaches the
`.vsix` to an auto-generated GitHub Release.

## Manual publishing (fallback)

```bash
npm run build && npx vitest run

# npm — order matters: core first (others depend on it)
npm publish -w @dtlint/core
npm publish -w @dtlint/language-server
npm publish -w dtlint

# VS Code extension
cd packages/vscode
node esbuild.mjs --production
npx vsce package --no-dependencies      # → dtlint-vscode-<version>.vsix
npx vsce publish --no-dependencies      # needs vsce login first
```

`--no-dependencies` is required: the extension is fully bundled by esbuild, so vsce
must not try to resolve npm dependencies (the monorepo's workspace links would
confuse it).

To test a `.vsix` before publishing: VS Code → Extensions panel → `⋯` menu →
*Install from VSIX*.

## After the first npm publish

- The composite GitHub Action (`action.yml`) becomes usable by consumers as
  `uses: nandkk05/dtlint@v1` — create a moving `v1` tag: `git tag -f v1 && git push -f origin v1`.
- Verify installs: `npm install -g dtlint && dtlint --version`, and
  `npm install -g @dtlint/language-server && dtlint-language-server --help`.

## Checklist before any release

- [ ] `npm run build` and `npm test` green
- [ ] `npm run lint:self` output looks right (fixture findings unchanged or intentionally updated)
- [ ] CHANGELOG.md has an entry for the version
- [ ] Versions bumped consistently across all workspace package.json files
- [ ] For extension changes: tested via F5 Extension Development Host against `examples/sample-app`
