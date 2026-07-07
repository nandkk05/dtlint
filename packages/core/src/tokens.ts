import * as fs from 'fs';
import { formatHex, parse } from 'culori';
import type { ColorToken, FontToken, SpacingToken, TokenIndex } from './types';

interface RawToken {
  path: string[];
  value: unknown;
  type: string | undefined;
}

function isTokenNode(node: Record<string, unknown>): boolean {
  return '$value' in node || 'value' in node;
}

function tokenValue(node: Record<string, unknown>): unknown {
  return '$value' in node ? node.$value : node.value;
}

function tokenType(node: Record<string, unknown>): string | undefined {
  return (node.$type ?? node.type) as string | undefined;
}

/** Flatten a DTCG / Style Dictionary token tree into path+value+type entries. */
function collectTokens(
  node: Record<string, unknown>,
  path: string[],
  inheritedType: string | undefined,
  out: RawToken[],
): void {
  const type = tokenType(node) ?? inheritedType;
  if (isTokenNode(node)) {
    out.push({ path, value: tokenValue(node), type });
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$') || typeof child !== 'object' || child === null) continue;
    collectTokens(child as Record<string, unknown>, [...path, key], type, out);
  }
}

/** Resolve "{color.brand.blue}" alias references, guarding against cycles. */
function resolveAliases(tokens: RawToken[]): RawToken[] {
  const byPath = new Map(tokens.map((t) => [t.path.join('.'), t]));
  const resolve = (t: RawToken, seen: Set<string>): unknown => {
    if (typeof t.value !== 'string') return t.value;
    const m = t.value.match(/^\{([^}]+)\}$/);
    if (!m) return t.value;
    const key = m[1];
    if (seen.has(key)) return undefined;
    const target = byPath.get(key);
    if (!target) return undefined;
    seen.add(key);
    return resolve(target, seen);
  };
  return tokens.map((t) => ({ ...t, value: resolve(t, new Set([t.path.join('.')])) }));
}

function kebab(path: string[]): string {
  return path
    .join('-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_.]+/g, '-')
    .toLowerCase();
}

function pxValue(value: unknown, rootFontSize = 16): number | null {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(-?\d*\.?\d+)(px|rem)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'rem' ? n * rootFontSize : n;
}

function looksLikeSpacingType(type: string | undefined, path: string[]): boolean {
  if (type === 'dimension' || type === 'spacing' || type === 'sizing' || type === 'borderRadius') {
    return true;
  }
  // Untyped token sets: infer from common group names
  const head = path[0]?.toLowerCase() ?? '';
  return type === undefined && /^(space|spacing|size|sizing|radius|radii)$/.test(head);
}

export function buildTokenIndex(tree: Record<string, unknown>): TokenIndex {
  const raw: RawToken[] = [];
  collectTokens(tree, [], undefined, raw);
  const resolved = resolveAliases(raw);

  const colors: ColorToken[] = [];
  const spacing: SpacingToken[] = [];
  const fonts: FontToken[] = [];

  for (const t of resolved) {
    if (t.value === undefined) continue;
    if (t.type === 'color' || (t.type === undefined && typeof t.value === 'string' && /^#|^rgb|^hsl/.test(t.value))) {
      const parsed = typeof t.value === 'string' ? parse(t.value) : undefined;
      if (parsed) {
        colors.push({ name: kebab(t.path), path: t.path, hex: formatHex(parsed) });
      }
      continue;
    }
    if (t.type === 'fontFamily' || t.type === 'fontFamilies') {
      const families = Array.isArray(t.value)
        ? t.value.map(String)
        : String(t.value).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
      fonts.push({ name: kebab(t.path), path: t.path, families });
      continue;
    }
    if (looksLikeSpacingType(t.type, t.path)) {
      const px = pxValue(t.value);
      if (px !== null) spacing.push({ name: kebab(t.path), path: t.path, px });
    }
  }

  return { colors, spacing, fonts };
}

export function loadTokenIndex(tokenFiles: string[]): TokenIndex {
  const index: TokenIndex = { colors: [], spacing: [], fonts: [] };
  for (const file of tokenFiles) {
    const tree = JSON.parse(fs.readFileSync(file, 'utf8'));
    const part = buildTokenIndex(tree);
    index.colors.push(...part.colors);
    index.spacing.push(...part.spacing);
    index.fonts.push(...part.fonts);
  }
  return index;
}
