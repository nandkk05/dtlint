/** Hex (#rgb/#rrggbb/#rrggbbaa), rgb()/rgba(), hsl()/hsla() literals. */
export const COLOR_RE =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|(?:rgb|hsl)a?\([^)]*\)/g;

/** A color literal and nothing else (for whole-string values like fill="#fff"). */
export const COLOR_EXACT_RE =
  /^(#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})|(?:rgb|hsl)a?\([^)]*\))$/;

export const PX_RE = /(-?\d*\.?\d+)px\b/g;

/**
 * Tailwind arbitrary values: utility-[#hex], utility-[Npx], utility-[rgb(...)].
 * Group 1 = utility prefix, group 2 = the bracketed raw value.
 */
export const TAILWIND_ARBITRARY_RE =
  /([a-zA-Z][a-zA-Z-]*)-\[(#[0-9a-fA-F]{3,8}|rgba?\([^\]]*\)|hsla?\([^\]]*\)|-?\d*\.?\d+px)\]/g;

export interface TailwindHit {
  /** Utility prefix, e.g. "bg", "text", "p" */
  utility: string;
  /** The raw value inside the brackets */
  rawValue: string;
  kind: 'color' | 'spacing';
  /** Offset of rawValue within the scanned string */
  index: number;
}

export function findTailwindArbitraryValues(text: string): TailwindHit[] {
  const hits: TailwindHit[] = [];
  for (const m of text.matchAll(TAILWIND_ARBITRARY_RE)) {
    const rawValue = m[2];
    hits.push({
      utility: m[1],
      rawValue,
      kind: rawValue.endsWith('px') ? 'spacing' : 'color',
      // m.index points at the utility; the value starts after "utility-["
      index: m.index! + m[1].length + 2,
    });
  }
  return hits;
}

/**
 * Maps between absolute character offsets and 1-based line / column
 * positions, matching postcss's 1-based column convention.
 */
export class LineIndex {
  private starts: number[] = [0];

  constructor(source: string) {
    for (let i = 0; i < source.length; i++) {
      if (source[i] === '\n') this.starts.push(i + 1);
    }
  }

  offsetAt(line: number, col: number): number {
    return this.starts[line - 1] + (col - 1);
  }

  positionAt(offset: number): { line: number; col: number } {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: offset - this.starts[lo] + 1 };
  }
}
