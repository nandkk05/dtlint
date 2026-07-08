import { parse as parseSfc } from '@vue/compiler-sfc';
import type { DtlintConfig, Finding, TokenIndex } from '../types';
import { matchColor, matchSpacing } from '../match';
import { scanCss } from './css';
import { scanJsx } from './jsx';
import { COLOR_RE, findTailwindArbitraryValues, LineIndex, PX_RE } from './text';

/** Shift block-local finding offsets to absolute file positions. */
function remap(findings: Finding[], baseOffset: number, fileLines: LineIndex): Finding[] {
  return findings.map((f) => {
    const start = f.start + baseOffset;
    const pos = fileLines.positionAt(start);
    return { ...f, start, end: f.end + baseOffset, line: pos.line, col: pos.col };
  });
}

const STYLE_ATTR_RE = /\bstyle\s*=\s*"([^"]*)"/g;
const CLASS_ATTR_RE = /\b(?:class|:class)\s*=\s*"([^"]*)"/g;

export function scanVue(
  source: string,
  file: string,
  index: TokenIndex,
  config: DtlintConfig,
): Finding[] {
  const findings: Finding[] = [];
  const fileLines = new LineIndex(source);

  let descriptor;
  try {
    descriptor = parseSfc(source, { filename: file }).descriptor;
  } catch {
    return findings;
  }

  const colorRule = config.rules['hardcoded-color'];
  const spacingRule = config.rules['hardcoded-spacing'];

  for (const style of descriptor.styles) {
    const cssFile = style.lang === 'scss' || style.lang === 'sass' ? `${file}.scss` : `${file}.css`;
    findings.push(
      ...remap(
        scanCss(style.content, cssFile, index, config).map((f) => ({ ...f, file })),
        style.loc.start.offset,
        fileLines,
      ),
    );
  }

  const script = descriptor.script ?? descriptor.scriptSetup;
  if (script) {
    findings.push(
      ...remap(
        scanJsx(script.content, `${file}.tsx`, index, config).map((f) => ({ ...f, file })),
        script.loc.start.offset,
        fileLines,
      ),
    );
  }

  if (descriptor.template) {
    const tpl = descriptor.template.content;
    const tplBase = descriptor.template.loc.start.offset;

    // Inline style="" attributes — treated like CSS declaration lists
    for (const attr of tpl.matchAll(STYLE_ATTR_RE)) {
      const css = attr[1];
      const cssBase = tplBase + attr.index! + attr[0].indexOf(css);
      if (colorRule.severity !== 'off') {
        for (const m of css.matchAll(COLOR_RE)) {
          const start = cssBase + m.index!;
          const pos = fileLines.positionAt(start);
          findings.push({
            file,
            kind: 'color',
            context: 'css-decl',
            rawValue: m[0],
            property: propertyBefore(css, m.index!),
            line: pos.line,
            col: pos.col,
            start,
            end: start + m[0].length,
            match: matchColor(m[0], index, colorRule, config.replacement.css),
          });
        }
      }
      if (spacingRule.severity !== 'off') {
        for (const m of css.matchAll(PX_RE)) {
          const prop = propertyBefore(css, m.index!);
          const px = parseFloat(m[1]);
          if (px === 0 || !prop || !spacingRule.properties.includes(prop)) continue;
          const start = cssBase + m.index!;
          const pos = fileLines.positionAt(start);
          findings.push({
            file,
            kind: 'spacing',
            context: 'css-decl',
            rawValue: m[0],
            property: prop,
            line: pos.line,
            col: pos.col,
            start,
            end: start + m[0].length,
            match: matchSpacing(px, index, spacingRule, config.replacement.css),
          });
        }
      }
    }

    // Tailwind arbitrary values in class="" attributes
    for (const attr of tpl.matchAll(CLASS_ATTR_RE)) {
      const classes = attr[1];
      const classBase = tplBase + attr.index! + attr[0].indexOf(classes);
      for (const hit of findTailwindArbitraryValues(classes)) {
        const rule = hit.kind === 'color' ? colorRule : spacingRule;
        if (rule.severity === 'off') continue;
        const start = classBase + hit.index;
        const pos = fileLines.positionAt(start);
        findings.push({
          file,
          kind: hit.kind,
          context: 'tailwind-arbitrary',
          rawValue: hit.rawValue,
          property: hit.utility,
          line: pos.line,
          col: pos.col,
          start,
          end: start + hit.rawValue.length,
          match:
            hit.kind === 'color'
              ? matchColor(hit.rawValue, index, colorRule, config.replacement.css)
              : matchSpacing(parseFloat(hit.rawValue), index, spacingRule, config.replacement.css),
        });
      }
    }
  }

  return findings.sort((a, b) => a.start - b.start);
}

function propertyBefore(text: string, index: number): string | undefined {
  const m = text.slice(0, index).match(/([a-zA-Z-]+)\s*:\s*[^;{}]*$/);
  return m?.[1]?.toLowerCase();
}
