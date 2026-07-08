export type FindingKind = 'color' | 'spacing' | 'font';

export type FindingContext =
  | 'css-decl'
  | 'jsx-style-string'
  | 'jsx-style-number'
  | 'jsx-attr-string'
  | 'tagged-template'
  | 'tailwind-arbitrary';

export interface Finding {
  file: string;
  kind: FindingKind;
  context: FindingContext;
  /** The raw offending text, e.g. "#1A73E8" or "17px" */
  rawValue: string;
  /** CSS property or style-object key the value was assigned to, when known */
  property?: string;
  line: number;
  col: number;
  /** Absolute character offsets of rawValue in the source file */
  start: number;
  end: number;
  match?: MatchResult;
}

export interface ColorToken {
  /** Kebab-case token name, e.g. "color-brand-blue" */
  name: string;
  /** Original token path, e.g. ["color", "brand", "blue"] */
  path: string[];
  /** Normalized hex value, e.g. "#1a73e8" */
  hex: string;
}

export interface SpacingToken {
  name: string;
  path: string[];
  px: number;
}

export interface FontToken {
  name: string;
  path: string[];
  families: string[];
}

export interface TokenIndex {
  colors: ColorToken[];
  spacing: SpacingToken[];
  fonts: FontToken[];
}

export interface MatchResult {
  token: string;
  /** CIEDE2000 distance for colors */
  deltaE?: number;
  /** Absolute px distance for spacing */
  deltaPx?: number;
  /** 0..1, 1 = exact match */
  confidence: number;
  /** Source text to substitute for the raw value */
  replacement: string;
  /** True when the match clears the auto-fix threshold */
  autofixable: boolean;
  /** Runner-up candidates, closest first */
  alternatives: Array<{ token: string; deltaE?: number; deltaPx?: number }>;
}

export type Severity = 'off' | 'warn' | 'error';

export interface ColorRuleConfig {
  severity: Severity;
  /** Matches at or below this ΔE are safe to auto-fix */
  autofixDeltaE: number;
  /** Matches at or below this ΔE are suggested; beyond it the value is flagged with no candidate */
  suggestDeltaE: number;
}

export interface SpacingRuleConfig {
  severity: Severity;
  autofixDeltaPx: number;
  suggestDeltaPx: number;
  /** CSS properties whose px values are checked */
  properties: string[];
}

export interface FontRuleConfig {
  severity: Severity;
}

export interface DtlintConfig {
  tokens: string[];
  rules: {
    'hardcoded-color': ColorRuleConfig;
    'hardcoded-spacing': SpacingRuleConfig;
    'generic-font': FontRuleConfig;
  };
  ignore: string[];
  /** Replacement templates; {name} is the kebab-case token name */
  replacement: {
    css: string;
    js: string;
  };
}
