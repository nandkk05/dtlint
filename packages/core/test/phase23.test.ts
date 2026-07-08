import { describe, expect, it } from 'vitest';
import { buildTokenIndex } from '../src/tokens';
import { scanVue, scanJsx } from '../src/scan';
import { defaultConfig } from '../src/config';
import { createBaseline, filterByBaseline } from '../src/baseline';
import { toSarif } from '../src/sarif';
import { replacementFor } from '../src/fix';
import type { DtlintConfig, Finding } from '../src/types';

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

describe('scanVue', () => {
  const sfc = `<template>
  <div style="color: #1a73e8; padding: 17px">
    <span class="bg-[#1A73E8] p-[17px]">hi</span>
  </div>
</template>

<script lang="ts">
export default {
  data() {
    return { style: { color: '#202124' } };
  },
};
</script>

<style scoped>
.card {
  margin: 17px;
  background: #1a73e8;
}
</style>
`;

  it('finds violations in template, script, and style blocks with absolute offsets', () => {
    const findings = scanVue(sfc, 'App.vue', index, config);
    const kinds = findings.map((f) => `${f.kind}:${f.context}`).sort();
    expect(kinds).toContain('color:css-decl'); // template inline style + style block
    expect(kinds).toContain('color:tailwind-arbitrary');
    expect(kinds).toContain('spacing:tailwind-arbitrary');

    // Every finding's offsets must slice the original source exactly
    for (const f of findings) {
      expect(sfc.slice(f.start, f.end)).toBe(f.rawValue);
    }
  });

  it('remaps line numbers to the full file', () => {
    const findings = scanVue(sfc, 'App.vue', index, config);
    const styleBlockFinding = findings.find((f) => f.line >= 16);
    expect(styleBlockFinding).toBeDefined();
  });
});

describe('tailwind arbitrary values in JSX', () => {
  it('flags className arbitrary values and suggests tokens without autofix', () => {
    const src = `const x = <div className="bg-[#1A73E8] p-[17px] flex" />;`;
    const findings = scanJsx(src, 'a.tsx', index, config);
    expect(findings).toHaveLength(2);
    const color = findings.find((f) => f.kind === 'color')!;
    expect(color.context).toBe('tailwind-arbitrary');
    expect(color.property).toBe('bg');
    expect(color.match?.token).toBe('color-brand-blue');
    expect(src.slice(color.start, color.end)).toBe('#1A73E8');
    // never auto-rewritten: theme class name can't be derived from tokens
    expect(replacementFor(color)).toBeUndefined();
  });
});

describe('baseline', () => {
  const mk = (rawValue: string, file = '/repo/a.css'): Finding => ({
    file,
    kind: 'color',
    context: 'css-decl',
    rawValue,
    property: 'color',
    line: 1,
    col: 1,
    start: 0,
    end: rawValue.length,
  });

  it('suppresses recorded findings and reports only new ones', () => {
    const old = [mk('#111111'), mk('#222222')];
    const baseline = createBaseline(old, '/repo');
    const now = [mk('#111111'), mk('#222222'), mk('#333333')];
    const { fresh, suppressed } = filterByBaseline(now, baseline, '/repo');
    expect(suppressed).toBe(2);
    expect(fresh.map((f) => f.rawValue)).toEqual(['#333333']);
  });

  it('counts duplicates: a second occurrence of a baselined value is fresh', () => {
    const baseline = createBaseline([mk('#111111')], '/repo');
    const now = [mk('#111111'), mk('#111111')];
    const { fresh } = filterByBaseline(now, baseline, '/repo');
    expect(fresh).toHaveLength(1);
  });

  it('is line-number independent', () => {
    const baseline = createBaseline([{ ...mk('#111111'), line: 5 }], '/repo');
    const moved = [{ ...mk('#111111'), line: 99 }];
    expect(filterByBaseline(moved, baseline, '/repo').fresh).toHaveLength(0);
  });
});

describe('toSarif', () => {
  it('emits valid SARIF 2.1.0 with rules, levels, and regions', () => {
    const f: Finding = {
      file: `${process.cwd()}/src/a.css`,
      kind: 'color',
      context: 'css-decl',
      rawValue: '#1a73e8',
      property: 'color',
      line: 3,
      col: 10,
      start: 20,
      end: 27,
      match: {
        token: 'color-brand-blue',
        deltaE: 0,
        confidence: 1,
        replacement: 'var(--color-brand-blue)',
        autofixable: true,
        alternatives: [],
      },
    };
    const sarif = toSarif([f], config) as any;
    expect(sarif.version).toBe('2.1.0');
    const run = sarif.runs[0];
    expect(run.tool.driver.name).toBe('dtlint');
    expect(run.tool.driver.rules.map((r: any) => r.id)).toEqual([
      'hardcoded-color',
      'hardcoded-spacing',
      'generic-font',
    ]);
    const result = run.results[0];
    expect(result.ruleId).toBe('hardcoded-color');
    expect(result.level).toBe('error');
    expect(result.message.text).toContain('color-brand-blue');
    expect(result.locations[0].physicalLocation.artifactLocation.uri).toBe('src/a.css');
    expect(result.locations[0].physicalLocation.region).toEqual({
      startLine: 3,
      startColumn: 10,
      endLine: 3,
      endColumn: 17,
    });
  });
});
