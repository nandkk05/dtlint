import type { Finding } from './types';

/**
 * Replacement text for a finding in its syntactic context. JSX numeric
 * style values (padding: 17) must become quoted strings to hold var().
 */
export function replacementFor(finding: Finding): string | undefined {
  const match = finding.match;
  if (!match) return undefined;
  // A Tailwind arbitrary value maps to a theme class we can't derive from
  // the token file alone — suggest the token, never rewrite automatically.
  if (finding.context === 'tailwind-arbitrary') return undefined;
  if (finding.context === 'jsx-style-number') return `'${match.replacement}'`;
  return match.replacement;
}

export interface FixResult {
  output: string;
  applied: Finding[];
  skipped: Finding[];
}

/**
 * Apply auto-fixable findings to source text via precise span replacement
 * (descending offset order so earlier spans stay valid). Findings below
 * the autofix threshold are returned as skipped for manual review.
 */
export function applyFixes(source: string, findings: Finding[]): FixResult {
  const applied: Finding[] = [];
  const skipped: Finding[] = [];

  const fixable = findings
    .filter((f) => {
      if (f.match?.autofixable && replacementFor(f) !== undefined) return true;
      skipped.push(f);
      return false;
    })
    .sort((a, b) => b.start - a.start);

  let output = source;
  let lastStart = Infinity;
  for (const f of fixable) {
    if (f.end > lastStart) {
      // overlapping span (shouldn't happen, but never corrupt the file)
      skipped.push(f);
      continue;
    }
    output = output.slice(0, f.start) + replacementFor(f)! + output.slice(f.end);
    lastStart = f.start;
    applied.push(f);
  }

  return { output, applied, skipped };
}
