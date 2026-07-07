import { describe, expect, it } from 'vitest';
import { buildTokenIndex } from '../src/tokens';
import { scanCss, scanJsx } from '../src/scan';
import { applyFixes } from '../src/fix';
import { defaultConfig } from '../src/config';
import type { DtlintConfig } from '../src/types';

const index = buildTokenIndex({
  color: {
    $type: 'color',
    brand: { blue: { $value: '#1A73E8' } },
    text: { primary: { $value: '#202124' } },
  },
  space: { $type: 'dimension', '2': { $value: '8px' }, '4': { $value: '16px' } },
  font: { $type: 'fontFamily', body: { $value: ['Inter', 'sans-serif'] } },
});

const config: DtlintConfig = { ...defaultConfig(), tokens: ['(inline)'] };

describe('scanCss', () => {
  it('finds hex colors with correct offsets', () => {
    const src = '.a {\n  color: #1a73e8;\n}\n';
    const [f] = scanCss(src, 'a.css', index, config);
    expect(f).toMatchObject({ kind: 'color', rawValue: '#1a73e8', line: 2, property: 'color' });
    expect(src.slice(f.start, f.end)).toBe('#1a73e8');
    expect(f.match?.autofixable).toBe(true);
  });

  it('finds off-scale px on spacing properties only', () => {
    const src = '.a { margin: 17px; width: 17px; }';
    const findings = scanCss(src, 'a.css', index, config).filter((f) => f.kind === 'spacing');
    expect(findings).toHaveLength(1);
    expect(findings[0].property).toBe('margin');
    expect(findings[0].match?.token).toBe('space-4');
  });

  it('ignores zero px and var() font-family values', () => {
    const src = '.a { margin: 0px; font-family: var(--font-body); }';
    expect(scanCss(src, 'a.css', index, config)).toHaveLength(0);
  });

  it('flags generic font stacks', () => {
    const src = '.a { font-family: Arial, sans-serif; }';
    const [f] = scanCss(src, 'a.css', index, config);
    expect(f.kind).toBe('font');
    expect(f.match?.token).toBe('font-body');
  });

  it('parses SCSS without crashing', () => {
    const src = '.a { &:hover { color: #1a73e8; } }';
    expect(scanCss(src, 'a.scss', index, config)).toHaveLength(1);
  });
});

describe('scanJsx', () => {
  it('finds colors and numeric px in style objects', () => {
    const src = `const x = <div style={{ backgroundColor: '#1A73E8', padding: 16 }} />;`;
    const findings = scanJsx(src, 'a.tsx', index, config);
    const color = findings.find((f) => f.kind === 'color')!;
    const spacing = findings.find((f) => f.kind === 'spacing')!;
    expect(src.slice(color.start, color.end)).toBe('#1A73E8');
    expect(color.match?.autofixable).toBe(true);
    expect(spacing).toMatchObject({ context: 'jsx-style-number', rawValue: '16' });
  });

  it('finds color-valued JSX attributes like fill', () => {
    const src = `const x = <rect fill="#1A73E8" title="#nothex" />;`;
    const findings = scanJsx(src, 'a.tsx', index, config);
    expect(findings).toHaveLength(1);
    expect(findings[0].property).toBe('fill');
  });

  it('scans styled-components template literals with property context', () => {
    const src = 'const W = styled.div`\n  color: #202124;\n  padding: 17px;\n  width: 17px;\n`;';
    const findings = scanJsx(src, 'a.tsx', index, config);
    expect(findings.map((f) => f.kind).sort()).toEqual(['color', 'spacing']);
    const spacing = findings.find((f) => f.kind === 'spacing')!;
    expect(spacing.property).toBe('padding');
  });
});

describe('applyFixes', () => {
  it('rewrites only autofixable spans and preserves everything else', () => {
    const src = '.a {\n  color: #1a73e8;\n  border-color: #3b82f6;\n}\n';
    const findings = scanCss(src, 'a.css', index, config);
    const { output, applied, skipped } = applyFixes(src, findings);
    expect(applied).toHaveLength(1);
    expect(skipped).toHaveLength(1);
    expect(output).toContain('color: var(--color-brand-blue);');
    expect(output).toContain('border-color: #3b82f6;');
  });

  it('quotes replacements for numeric JSX style values', () => {
    const src = `const x = <div style={{ padding: 16 }} />;`;
    const findings = scanJsx(src, 'a.tsx', index, config);
    const { output } = applyFixes(src, findings);
    expect(output).toContain(`padding: 'var(--space-4)'`);
  });
});
