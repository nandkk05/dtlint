import * as fs from 'fs';
import * as path from 'path';
import type { Finding } from './types';

/**
 * Baseline for incremental adoption: a count of pre-existing violations
 * per fingerprint. Fingerprints are line-number-free so unrelated edits
 * (adding a line above a legacy value) don't resurface old findings —
 * only *new* occurrences of a value beyond the recorded count are reported.
 */
export interface Baseline {
  version: 1;
  fingerprints: Record<string, number>;
}

export function fingerprint(f: Finding, cwd: string): string {
  const rel = path.relative(cwd, f.file).split(path.sep).join('/');
  return `${rel}|${f.kind}|${f.rawValue}|${f.property ?? ''}`;
}

export function createBaseline(findings: Finding[], cwd = process.cwd()): Baseline {
  const fingerprints: Record<string, number> = {};
  for (const f of findings) {
    const key = fingerprint(f, cwd);
    fingerprints[key] = (fingerprints[key] ?? 0) + 1;
  }
  return { version: 1, fingerprints };
}

/** Findings not covered by the baseline (new debt only). */
export function filterByBaseline(
  findings: Finding[],
  baseline: Baseline,
  cwd = process.cwd(),
): { fresh: Finding[]; suppressed: number } {
  const budget = { ...baseline.fingerprints };
  const fresh: Finding[] = [];
  let suppressed = 0;
  for (const f of findings) {
    const key = fingerprint(f, cwd);
    if (budget[key] && budget[key] > 0) {
      budget[key] -= 1;
      suppressed += 1;
    } else {
      fresh.push(f);
    }
  }
  return { fresh, suppressed };
}

export const BASELINE_FILENAME = '.dtlint-baseline.json';

export function loadBaseline(filePath: string): Baseline | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (raw?.version !== 1 || typeof raw.fingerprints !== 'object') {
    throw new Error(`Invalid baseline file: ${filePath}`);
  }
  return raw as Baseline;
}

export function saveBaseline(baseline: Baseline, filePath: string): void {
  fs.writeFileSync(filePath, JSON.stringify(baseline, null, 2) + '\n');
}
