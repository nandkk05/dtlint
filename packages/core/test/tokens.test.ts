import { describe, expect, it } from 'vitest';
import { buildTokenIndex } from '../src/tokens';

describe('buildTokenIndex', () => {
  it('flattens DTCG color tokens with inherited $type', () => {
    const index = buildTokenIndex({
      color: {
        $type: 'color',
        brand: { blue: { $value: '#1A73E8' } },
      },
    });
    expect(index.colors).toEqual([
      { name: 'color-brand-blue', path: ['color', 'brand', 'blue'], hex: '#1a73e8' },
    ]);
  });

  it('resolves alias references', () => {
    const index = buildTokenIndex({
      color: {
        $type: 'color',
        base: { $value: '#ff0000' },
        alias: { $value: '{color.base}' },
      },
    });
    expect(index.colors.map((c) => c.hex)).toEqual(['#ff0000', '#ff0000']);
  });

  it('survives circular aliases without hanging', () => {
    const index = buildTokenIndex({
      color: {
        $type: 'color',
        a: { $value: '{color.b}' },
        b: { $value: '{color.a}' },
      },
    });
    expect(index.colors).toEqual([]);
  });

  it('reads legacy Style Dictionary value/type keys', () => {
    const index = buildTokenIndex({
      spacing: { small: { value: '8px', type: 'spacing' } },
    });
    expect(index.spacing).toEqual([
      { name: 'spacing-small', path: ['spacing', 'small'], px: 8 },
    ]);
  });

  it('converts rem dimensions to px and parses font families', () => {
    const index = buildTokenIndex({
      space: { $type: 'dimension', '4': { $value: '1rem' } },
      font: { $type: 'fontFamily', body: { $value: ['Inter', 'sans-serif'] } },
    });
    expect(index.spacing[0].px).toBe(16);
    expect(index.fonts[0].families).toEqual(['Inter', 'sans-serif']);
  });
});
