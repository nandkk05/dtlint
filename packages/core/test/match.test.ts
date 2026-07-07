import { describe, expect, it } from 'vitest';
import { buildTokenIndex } from '../src/tokens';
import { matchColor, matchFont, matchSpacing } from '../src/match';
import type { ColorRuleConfig, FontRuleConfig, SpacingRuleConfig } from '../src/types';

const index = buildTokenIndex({
  color: {
    $type: 'color',
    brand: { blue: { $value: '#1A73E8' }, red: { $value: '#D93025' } },
    text: { inverse: { $value: '#FFFFFF' } },
  },
  space: {
    $type: 'dimension',
    '2': { $value: '8px' },
    '4': { $value: '16px' },
  },
  font: {
    $type: 'fontFamily',
    body: { $value: ['Inter', 'system-ui', 'sans-serif'] },
  },
});

const colorRule: ColorRuleConfig = { severity: 'error', autofixDeltaE: 2, suggestDeltaE: 10 };
const spacingRule: SpacingRuleConfig = {
  severity: 'warn',
  autofixDeltaPx: 0,
  suggestDeltaPx: 4,
  properties: [],
};
const fontRule: FontRuleConfig = { severity: 'error' };

describe('matchColor', () => {
  it('exact hex match is autofixable with ΔE 0', () => {
    const m = matchColor('#1A73E8', index, colorRule, 'var(--{name})');
    expect(m).toMatchObject({
      token: 'color-brand-blue',
      deltaE: 0,
      autofixable: true,
      replacement: 'var(--color-brand-blue)',
    });
  });

  it('near-miss suggests but does not autofix', () => {
    const m = matchColor('#3b82f6', index, colorRule, 'var(--{name})');
    expect(m?.token).toBe('color-brand-blue');
    expect(m?.autofixable).toBe(false);
    expect(m?.deltaE).toBeGreaterThan(2);
    expect(m?.deltaE).toBeLessThanOrEqual(10);
  });

  it('matches rgb() input against hex tokens', () => {
    const m = matchColor('rgb(217, 48, 37)', index, colorRule, 'var(--{name})');
    expect(m?.token).toBe('color-brand-red');
    expect(m?.autofixable).toBe(true);
  });

  it('returns undefined beyond suggestDeltaE', () => {
    const m = matchColor('#00ff9c', index, colorRule, 'var(--{name})');
    expect(m).toBeUndefined();
  });

  it('ranks alternatives by perceptual distance', () => {
    const m = matchColor('#1A73E8', index, colorRule, 'var(--{name})');
    expect(m?.alternatives.length).toBeGreaterThan(0);
    const ds = m!.alternatives.map((a) => a.deltaE!);
    expect([...ds].sort((a, b) => a - b)).toEqual(ds);
  });
});

describe('matchSpacing', () => {
  it('exact scale value is autofixable', () => {
    const m = matchSpacing(16, index, spacingRule, 'var(--{name})');
    expect(m).toMatchObject({ token: 'space-4', deltaPx: 0, autofixable: true });
  });

  it('off-scale value suggests the nearest step', () => {
    const m = matchSpacing(17, index, spacingRule, 'var(--{name})');
    expect(m).toMatchObject({ token: 'space-4', deltaPx: 1, autofixable: false });
  });

  it('returns undefined when nothing is close', () => {
    expect(matchSpacing(100, index, spacingRule, 'var(--{name})')).toBeUndefined();
  });
});

describe('matchFont', () => {
  it('accepts stacks whose primary family is token-approved', () => {
    expect(matchFont('Inter, sans-serif', index, fontRule, 'var(--{name})').compliant).toBe(true);
  });

  it('flags generic stacks and suggests a token', () => {
    const r = matchFont('Arial, sans-serif', index, fontRule, 'var(--{name})');
    expect(r.compliant).toBe(false);
    expect(r.match?.token).toBe('font-body');
  });
});
