import postcss, { Declaration } from 'postcss';
import scssSyntax from 'postcss-scss';
import type { DtlintConfig, Finding, TokenIndex } from '../types';
import { matchColor, matchFont, matchSpacing } from '../match';
import { COLOR_RE, LineIndex, PX_RE } from './text';

/**
 * Offset of a declaration's value within the source file. postcss's
 * start offset points at the property name; the value begins after the
 * property and the between-raws (typically ": ").
 */
function valueOffset(decl: Declaration, lines: LineIndex): number {
  const start = lines.offsetAt(decl.source!.start!.line, decl.source!.start!.column);
  return start + decl.prop.length + (decl.raws.between ?? ': ').length;
}

export function scanCss(
  source: string,
  file: string,
  index: TokenIndex,
  config: DtlintConfig,
): Finding[] {
  const findings: Finding[] = [];
  const lines = new LineIndex(source);
  const syntax = /\.(scss|sass|less)$/.test(file) ? scssSyntax : undefined;

  let root;
  try {
    root = postcss.parse(source, { from: file, ...(syntax ? { parser: syntax } : {}) });
  } catch {
    return findings; // unparseable file — skip rather than crash the run
  }

  const colorRule = config.rules['hardcoded-color'];
  const spacingRule = config.rules['hardcoded-spacing'];
  const fontRule = config.rules['generic-font'];

  root.walkDecls((decl) => {
    if (!decl.source?.start) return;
    const base = valueOffset(decl, lines);
    const value = decl.value;

    if (colorRule.severity !== 'off') {
      for (const m of value.matchAll(COLOR_RE)) {
        const raw = m[0];
        const start = base + m.index!;
        const pos = lines.positionAt(start);
        findings.push({
          file,
          kind: 'color',
          context: 'css-decl',
          rawValue: raw,
          property: decl.prop,
          line: pos.line,
          col: pos.col,
          start,
          end: start + raw.length,
          match: matchColor(raw, index, colorRule, config.replacement.css),
        });
      }
    }

    if (
      spacingRule.severity !== 'off' &&
      spacingRule.properties.includes(decl.prop.toLowerCase())
    ) {
      for (const m of value.matchAll(PX_RE)) {
        const px = parseFloat(m[1]);
        if (px === 0) continue;
        const raw = m[0];
        const start = base + m.index!;
        const pos = lines.positionAt(start);
        findings.push({
          file,
          kind: 'spacing',
          context: 'css-decl',
          rawValue: raw,
          property: decl.prop,
          line: pos.line,
          col: pos.col,
          start,
          end: start + raw.length,
          match: matchSpacing(px, index, spacingRule, config.replacement.css),
        });
      }
    }

    if (fontRule.severity !== 'off' && decl.prop.toLowerCase() === 'font-family') {
      if (value.includes('var(') || value.includes('$')) return;
      const { compliant, match } = matchFont(value, index, fontRule, config.replacement.css);
      if (!compliant) {
        const start = base;
        const pos = lines.positionAt(start);
        findings.push({
          file,
          kind: 'font',
          context: 'css-decl',
          rawValue: value,
          property: decl.prop,
          line: pos.line,
          col: pos.col,
          start,
          end: start + value.length,
          match,
        });
      }
    }
  });

  return findings;
}
