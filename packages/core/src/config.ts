import * as fs from 'fs';
import * as path from 'path';
import type { DtlintConfig } from './types';

export const DEFAULT_SPACING_PROPERTIES = [
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'gap',
  'row-gap',
  'column-gap',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'border-radius',
];

export function defaultConfig(): DtlintConfig {
  return {
    tokens: [],
    rules: {
      'hardcoded-color': { severity: 'error', autofixDeltaE: 2, suggestDeltaE: 10 },
      'hardcoded-spacing': {
        severity: 'warn',
        autofixDeltaPx: 0,
        suggestDeltaPx: 4,
        properties: DEFAULT_SPACING_PROPERTIES,
      },
      'generic-font': { severity: 'error' },
    },
    ignore: ['**/node_modules/**', '**/dist/**', '**/build/**'],
    replacement: {
      css: 'var(--{name})',
      js: 'var(--{name})',
    },
  };
}

const CONFIG_FILENAMES = ['.dtlintrc.json', '.dtlintrc', 'dtlint.config.json'];

export function findConfigFile(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (;;) {
    for (const name of CONFIG_FILENAMES) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function loadConfig(configPath: string): DtlintConfig {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const base = defaultConfig();
  const configDir = path.dirname(path.resolve(configPath));
  const merged: DtlintConfig = {
    tokens: (raw.tokens ?? []).map((p: string) => path.resolve(configDir, p)),
    rules: {
      'hardcoded-color': { ...base.rules['hardcoded-color'], ...raw.rules?.['hardcoded-color'] },
      'hardcoded-spacing': {
        ...base.rules['hardcoded-spacing'],
        ...raw.rules?.['hardcoded-spacing'],
      },
      'generic-font': { ...base.rules['generic-font'], ...raw.rules?.['generic-font'] },
    },
    ignore: [...base.ignore, ...(raw.ignore ?? [])],
    replacement: { ...base.replacement, ...raw.replacement },
  };
  if (merged.tokens.length === 0) {
    throw new Error(`No token files configured in ${configPath} — set "tokens" to your design token JSON path(s)`);
  }
  return merged;
}
