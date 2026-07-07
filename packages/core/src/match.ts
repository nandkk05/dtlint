import { differenceCiede2000, parse } from 'culori';
import type {
  ColorRuleConfig,
  DtlintConfig,
  FontRuleConfig,
  MatchResult,
  SpacingRuleConfig,
  TokenIndex,
} from './types';

const deltaE = differenceCiede2000();

function applyTemplate(template: string, name: string): string {
  return template.replace('{name}', name);
}

export function matchColor(
  raw: string,
  index: TokenIndex,
  rule: ColorRuleConfig,
  replacementTemplate: string,
): MatchResult | undefined {
  const input = parse(raw);
  if (!input || index.colors.length === 0) return undefined;

  const ranked = index.colors
    .map((t) => ({ token: t, d: deltaE(input, t.hex) }))
    .sort((a, b) => a.d - b.d);

  const best = ranked[0];
  if (best.d > rule.suggestDeltaE) return undefined;

  return {
    token: best.token.name,
    deltaE: round(best.d),
    confidence: round(Math.max(0, 1 - best.d / rule.suggestDeltaE)),
    replacement: applyTemplate(replacementTemplate, best.token.name),
    autofixable: best.d <= rule.autofixDeltaE,
    alternatives: ranked.slice(1, 4).map((r) => ({ token: r.token.name, deltaE: round(r.d) })),
  };
}

export function matchSpacing(
  px: number,
  index: TokenIndex,
  rule: SpacingRuleConfig,
  replacementTemplate: string,
): MatchResult | undefined {
  if (index.spacing.length === 0) return undefined;

  const ranked = index.spacing
    .map((t) => ({ token: t, d: Math.abs(t.px - px) }))
    .sort((a, b) => a.d - b.d);

  const best = ranked[0];
  if (best.d > rule.suggestDeltaPx) return undefined;

  return {
    token: best.token.name,
    deltaPx: round(best.d),
    confidence: round(Math.max(0, 1 - best.d / (rule.suggestDeltaPx || 1))),
    replacement: applyTemplate(replacementTemplate, best.token.name),
    autofixable: best.d <= rule.autofixDeltaPx,
    alternatives: ranked.slice(1, 4).map((r) => ({ token: r.token.name, deltaPx: round(r.d) })),
  };
}

/**
 * A font stack passes when its first (primary) family is one of the
 * token-approved families; otherwise the nearest token (if any) is suggested.
 */
export function matchFont(
  stack: string,
  index: TokenIndex,
  _rule: FontRuleConfig,
  replacementTemplate: string,
): { compliant: boolean; match?: MatchResult } {
  const families = stack.split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '').toLowerCase());
  if (families.length === 0 || index.fonts.length === 0) return { compliant: true };

  const primary = families[0];
  for (const t of index.fonts) {
    if (t.families.some((f) => f.toLowerCase() === primary)) return { compliant: true };
  }

  // Suggest a token sharing any family with the stack, else the first font token
  const shared = index.fonts.find((t) =>
    t.families.some((f) => families.includes(f.toLowerCase())),
  );
  const suggestion = shared ?? index.fonts[0];
  return {
    compliant: false,
    match: {
      token: suggestion.name,
      confidence: shared ? 0.8 : 0.3,
      replacement: applyTemplate(replacementTemplate, suggestion.name),
      autofixable: false,
      alternatives: index.fonts
        .filter((t) => t !== suggestion)
        .slice(0, 3)
        .map((t) => ({ token: t.name })),
    },
  };
}

export function ruleForKind(config: DtlintConfig, kind: 'color' | 'spacing' | 'font') {
  switch (kind) {
    case 'color':
      return config.rules['hardcoded-color'];
    case 'spacing':
      return config.rules['hardcoded-spacing'];
    case 'font':
      return config.rules['generic-font'];
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
