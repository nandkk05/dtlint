import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import type * as t from '@babel/types';
import type { DtlintConfig, Finding, FindingContext, TokenIndex } from '../types';
import { matchColor, matchSpacing } from '../match';
import {
  COLOR_EXACT_RE,
  COLOR_RE,
  findTailwindArbitraryValues,
  LineIndex,
  PX_RE,
} from './text';

function camelToKebab(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Nearest `prop:` preceding `index` in CSS-ish template text. */
function propertyBefore(text: string, index: number): string | undefined {
  const before = text.slice(0, index);
  const m = before.match(/([a-zA-Z-]+)\s*:\s*[^;{}]*$/);
  return m?.[1]?.toLowerCase();
}

export function scanJsx(
  source: string,
  file: string,
  index: TokenIndex,
  config: DtlintConfig,
): Finding[] {
  const findings: Finding[] = [];
  const lines = new LineIndex(source);

  let ast;
  try {
    ast = parse(source, {
      sourceType: 'unambiguous',
      plugins: ['jsx', 'typescript', 'decorators-legacy'],
      errorRecovery: true,
    });
  } catch {
    return findings;
  }

  const colorRule = config.rules['hardcoded-color'];
  const spacingRule = config.rules['hardcoded-spacing'];
  const jsTemplate = config.replacement.js;

  const addColor = (raw: string, start: number, context: FindingContext, property?: string) => {
    if (colorRule.severity === 'off') return;
    const pos = lines.positionAt(start);
    findings.push({
      file,
      kind: 'color',
      context,
      rawValue: raw,
      property,
      line: pos.line,
      col: pos.col,
      start,
      end: start + raw.length,
      match: matchColor(raw, index, colorRule, jsTemplate),
    });
  };

  const addSpacing = (
    raw: string,
    px: number,
    start: number,
    context: FindingContext,
    property?: string,
  ) => {
    if (spacingRule.severity === 'off' || px === 0) return;
    const pos = lines.positionAt(start);
    findings.push({
      file,
      kind: 'spacing',
      context,
      rawValue: raw,
      property,
      line: pos.line,
      col: pos.col,
      start,
      end: start + raw.length,
      match: matchSpacing(px, index, spacingRule, jsTemplate),
    });
  };

  const scanStyleObject = (obj: t.ObjectExpression) => {
    for (const prop of obj.properties) {
      if (prop.type !== 'ObjectProperty') continue;
      const key =
        prop.key.type === 'Identifier'
          ? prop.key.name
          : prop.key.type === 'StringLiteral'
            ? prop.key.value
            : undefined;
      if (!key) continue;
      const cssProp = camelToKebab(key);
      const v = prop.value;

      if (v.type === 'StringLiteral' && typeof v.start === 'number') {
        const inner = v.value;
        const innerStart = v.start + 1; // skip opening quote
        for (const m of inner.matchAll(COLOR_RE)) {
          addColor(m[0], innerStart + m.index!, 'jsx-style-string', cssProp);
        }
        if (spacingRule.properties.includes(cssProp)) {
          for (const m of inner.matchAll(PX_RE)) {
            addSpacing(m[0], parseFloat(m[1]), innerStart + m.index!, 'jsx-style-string', cssProp);
          }
        }
      } else if (
        v.type === 'NumericLiteral' &&
        typeof v.start === 'number' &&
        spacingRule.properties.includes(cssProp)
      ) {
        // React interprets bare numbers in style objects as px
        addSpacing(String(v.value), v.value, v.start, 'jsx-style-number', cssProp);
      }
    }
  };

  const scanTemplateLiteral = (tpl: t.TemplateLiteral) => {
    for (const quasi of tpl.quasis) {
      if (typeof quasi.start !== 'number') continue;
      const text = quasi.value.raw;
      for (const m of text.matchAll(COLOR_RE)) {
        addColor(m[0], quasi.start + m.index!, 'tagged-template', propertyBefore(text, m.index!));
      }
      for (const m of text.matchAll(PX_RE)) {
        const prop = propertyBefore(text, m.index!);
        if (prop && spacingRule.properties.includes(prop)) {
          addSpacing(m[0], parseFloat(m[1]), quasi.start + m.index!, 'tagged-template', prop);
        }
      }
    }
  };

  const isStyledTag = (tag: t.Expression): boolean => {
    if (tag.type === 'MemberExpression') {
      // styled.div
      return tag.object.type === 'Identifier' && tag.object.name === 'styled';
    }
    if (tag.type === 'CallExpression') {
      // styled(Component)
      return tag.callee.type === 'Identifier' && tag.callee.name === 'styled';
    }
    // css`` / keyframes`` / createGlobalStyle``
    return (
      tag.type === 'Identifier' && ['css', 'keyframes', 'createGlobalStyle'].includes(tag.name)
    );
  };

  traverse(ast, {
    JSXAttribute(path) {
      const { node } = path;
      if (node.name.type !== 'JSXIdentifier') return;

      if (
        node.name.name === 'style' &&
        node.value?.type === 'JSXExpressionContainer' &&
        node.value.expression.type === 'ObjectExpression'
      ) {
        scanStyleObject(node.value.expression);
        return;
      }

      // Tailwind arbitrary values in className="bg-[#1A73E8] p-[17px]"
      if (
        (node.name.name === 'className' || node.name.name === 'class') &&
        node.value?.type === 'StringLiteral' &&
        typeof node.value.start === 'number'
      ) {
        const innerStart = node.value.start + 1;
        for (const hit of findTailwindArbitraryValues(node.value.value)) {
          const start = innerStart + hit.index;
          const pos = lines.positionAt(start);
          const rule = hit.kind === 'color' ? colorRule : spacingRule;
          if (rule.severity === 'off') continue;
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
                ? matchColor(hit.rawValue, index, colorRule, jsTemplate)
                : matchSpacing(parseFloat(hit.rawValue), index, spacingRule, jsTemplate),
          });
        }
        return;
      }

      // fill="#1A73E8", stroke="rgb(...)", color="#fff" on any element
      if (
        node.value?.type === 'StringLiteral' &&
        typeof node.value.start === 'number' &&
        COLOR_EXACT_RE.test(node.value.value)
      ) {
        addColor(node.value.value, node.value.start + 1, 'jsx-attr-string', node.name.name);
      }
    },
    TaggedTemplateExpression(path) {
      if (isStyledTag(path.node.tag)) scanTemplateLiteral(path.node.quasi);
    },
  });

  return findings;
}
