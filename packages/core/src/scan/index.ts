import * as fs from 'fs';
import * as path from 'path';
import type { DtlintConfig, Finding, TokenIndex } from '../types';
import { scanCss } from './css';
import { scanJsx } from './jsx';

const CSS_EXTS = new Set(['.css', '.scss', '.sass', '.less']);
const JS_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts']);

export function scanSource(
  source: string,
  file: string,
  index: TokenIndex,
  config: DtlintConfig,
): Finding[] {
  const ext = path.extname(file).toLowerCase();
  if (CSS_EXTS.has(ext)) return scanCss(source, file, index, config);
  if (JS_EXTS.has(ext)) return scanJsx(source, file, index, config);
  if (ext === '.vue') {
    // Phase 2: proper SFC parsing. Until then a Vue file's <style> block
    // parses acceptably with the SCSS-tolerant CSS scanner on the raw text.
    return scanCss(source, file, index, config);
  }
  return [];
}

export function scanFile(file: string, index: TokenIndex, config: DtlintConfig): Finding[] {
  const source = fs.readFileSync(file, 'utf8');
  return scanSource(source, file, index, config);
}

export { scanCss, scanJsx };
