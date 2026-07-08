import * as path from 'path';
import type { DtlintConfig, Finding } from './types';
import { ruleForKind } from './match';

const RULE_META = {
  'hardcoded-color': {
    name: 'Hardcoded color',
    description:
      'A color literal is hardcoded instead of referencing a design token. The nearest token is suggested via CIEDE2000 perceptual distance.',
  },
  'hardcoded-spacing': {
    name: 'Hardcoded spacing',
    description:
      'A pixel measurement is hardcoded instead of referencing a spacing-scale token.',
  },
  'generic-font': {
    name: 'Generic font stack',
    description:
      'A font-family stack does not start with a token-approved family.',
  },
} as const;

function ruleIdFor(f: Finding): keyof typeof RULE_META {
  return f.kind === 'color'
    ? 'hardcoded-color'
    : f.kind === 'spacing'
      ? 'hardcoded-spacing'
      : 'generic-font';
}

function messageFor(f: Finding): string {
  if (!f.match) {
    return `Hardcoded ${f.kind} '${f.rawValue}' has no design token within threshold — needs a design decision.`;
  }
  const dist =
    f.match.deltaE !== undefined
      ? ` (deltaE ${f.match.deltaE})`
      : f.match.deltaPx !== undefined
        ? ` (delta ${f.match.deltaPx}px)`
        : '';
  return `Hardcoded ${f.kind} '${f.rawValue}' — use design token '${f.match.token}'${dist}${
    f.match.autofixable ? '; auto-fixable with `dtlint fix`' : ''
  }.`;
}

/** Format findings as a SARIF 2.1.0 log for GitHub code-scanning upload. */
export function toSarif(findings: Finding[], config: DtlintConfig, cwd = process.cwd()): object {
  return {
    $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'dtlint',
            informationUri: 'https://github.com/nandkk05/dtlint',
            version: '0.2.0',
            rules: Object.entries(RULE_META).map(([id, meta]) => ({
              id,
              name: meta.name,
              shortDescription: { text: meta.name },
              fullDescription: { text: meta.description },
              helpUri: 'https://github.com/nandkk05/dtlint#rules',
            })),
          },
        },
        results: findings.map((f) => ({
          ruleId: ruleIdFor(f),
          level: ruleForKind(config, f.kind).severity === 'error' ? 'error' : 'warning',
          message: { text: messageFor(f) },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: path.relative(cwd, f.file).split(path.sep).join('/'),
                  uriBaseId: '%SRCROOT%',
                },
                region: {
                  startLine: f.line,
                  startColumn: f.col,
                  endLine: f.line,
                  endColumn: f.col + (f.end - f.start),
                },
              },
            },
          ],
        })),
      },
    ],
  };
}
