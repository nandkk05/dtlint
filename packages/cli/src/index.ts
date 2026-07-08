#!/usr/bin/env node
import * as fs from 'fs';
import * as path from 'path';
import { Command } from 'commander';
import fg from 'fast-glob';
import pc from 'picocolors';
import {
  applyFixes,
  createBaseline,
  filterByBaseline,
  findConfigFile,
  loadBaseline,
  loadConfig,
  loadTokenIndex,
  replacementFor,
  ruleForKind,
  saveBaseline,
  scanSource,
  toSarif,
  BASELINE_FILENAME,
  type DtlintConfig,
  type Finding,
  type TokenIndex,
} from '@dtlint/core';

const SCANNABLE = '**/*.{css,scss,sass,less,js,jsx,ts,tsx,vue}';

interface RunContext {
  config: DtlintConfig;
  index: TokenIndex;
  files: string[];
  /** Directory containing the resolved config; baseline lives beside it */
  configDir: string;
}

function setup(paths: string[], configOpt?: string): RunContext {
  const configPath = configOpt
    ? path.resolve(configOpt)
    : findConfigFile(paths[0] ? path.resolve(paths[0]) : process.cwd());
  if (!configPath) {
    console.error(pc.red('dtlint: no .dtlintrc.json found (searched up from the target path)'));
    process.exit(2);
  }
  const config = loadConfig(configPath);
  const index = loadTokenIndex(config.tokens);

  const globs = (paths.length ? paths : ['.']).map((p) => {
    const abs = path.resolve(p);
    return fs.existsSync(abs) && fs.statSync(abs).isDirectory()
      ? `${abs.replace(/\\/g, '/')}/${SCANNABLE}`
      : abs.replace(/\\/g, '/');
  });
  const files = fg.sync(globs, { ignore: config.ignore, absolute: true });
  return { config, index, files, configDir: path.dirname(configPath) };
}

function scanAll(ctx: RunContext): Finding[] {
  const findings: Finding[] = [];
  for (const file of ctx.files) {
    const source = fs.readFileSync(file, 'utf8');
    findings.push(...scanSource(source, file, ctx.index, ctx.config));
  }
  return findings;
}

/**
 * Apply the baseline beside the config file (if present and not disabled),
 * so legacy debt is suppressed and only new violations surface.
 */
function applyBaseline(findings: Finding[], ctx: RunContext, disabled: boolean): Finding[] {
  if (disabled) return findings;
  const baselinePath = path.join(ctx.configDir, BASELINE_FILENAME);
  const baseline = loadBaseline(baselinePath);
  if (!baseline) return findings;
  const { fresh, suppressed } = filterByBaseline(findings, baseline);
  if (suppressed > 0) {
    console.log(pc.dim(`baseline: ${suppressed} pre-existing finding(s) suppressed (${BASELINE_FILENAME})`));
  }
  return fresh;
}

function severityOf(f: Finding, config: DtlintConfig): 'warn' | 'error' {
  const sev = ruleForKind(config, f.kind).severity;
  return sev === 'error' ? 'error' : 'warn';
}

function isAutofixable(f: Finding): boolean {
  return Boolean(f.match?.autofixable) && replacementFor(f) !== undefined;
}

function describe(f: Finding): string {
  if (!f.match) return `no token within threshold — needs a design decision`;
  const dist =
    f.match.deltaE !== undefined
      ? `ΔE ${f.match.deltaE}`
      : f.match.deltaPx !== undefined
        ? `Δ ${f.match.deltaPx}px`
        : '';
  const fix = isAutofixable(f) ? pc.green(' (auto-fixable)') : '';
  return `use ${pc.cyan(f.match.token)}${dist ? ` [${dist}]` : ''}${fix}`;
}

function printHuman(findings: Finding[], config: DtlintConfig): void {
  const byFile = new Map<string, Finding[]>();
  for (const f of findings) {
    const list = byFile.get(f.file) ?? [];
    list.push(f);
    byFile.set(f.file, list);
  }
  for (const [file, list] of byFile) {
    console.log(pc.underline(path.relative(process.cwd(), file)));
    for (const f of list.sort((a, b) => a.line - b.line)) {
      const sev = severityOf(f, config);
      const sevLabel = sev === 'error' ? pc.red('error') : pc.yellow('warn ');
      const loc = pc.dim(`${f.line}:${f.col}`);
      const prop = f.property ? pc.dim(` (${f.property})`) : '';
      console.log(
        `  ${loc}  ${sevLabel}  ${pc.bold(f.rawValue)}${prop} → ${describe(f)}`,
      );
    }
    console.log();
  }
}

function summarize(findings: Finding[], config: DtlintConfig) {
  const errors = findings.filter((f) => severityOf(f, config) === 'error').length;
  const warnings = findings.length - errors;
  const autofixable = findings.filter(isAutofixable).length;
  return { errors, warnings, autofixable };
}

const program = new Command()
  .name('dtlint')
  .description('Design token linter: flags hardcoded values and suggests the nearest token')
  .version('0.1.0');

program
  .command('scan')
  .argument('[paths...]', 'files or directories to scan', [])
  .option('-c, --config <path>', 'path to .dtlintrc.json')
  .option('-f, --format <format>', 'output format: human | json | sarif', 'human')
  .option('-o, --output <file>', 'write output to a file instead of stdout')
  .option('--json', 'shorthand for --format json')
  .option('--no-baseline', 'ignore an existing .dtlint-baseline.json')
  .description('scan for hardcoded values and print suggestions')
  .action(
    (
      paths: string[],
      opts: { config?: string; format: string; output?: string; json?: boolean; baseline: boolean },
    ) => {
      const ctx = setup(paths, opts.config);
      const findings = applyBaseline(scanAll(ctx), ctx, !opts.baseline);
      const format = opts.json ? 'json' : opts.format;

      const emit = (text: string) =>
        opts.output ? fs.writeFileSync(opts.output, text + '\n') : console.log(text);

      if (format === 'json') {
        emit(JSON.stringify(findings, null, 2));
        return;
      }
      if (format === 'sarif') {
        emit(JSON.stringify(toSarif(findings, ctx.config), null, 2));
        if (opts.output) console.log(pc.green(`SARIF written to ${opts.output}`));
        return;
      }
      printHuman(findings, ctx.config);
      const { errors, warnings, autofixable } = summarize(findings, ctx.config);
      console.log(
        `${findings.length} finding(s): ${pc.red(`${errors} error(s)`)}, ${pc.yellow(
          `${warnings} warning(s)`,
        )}, ${pc.green(`${autofixable} auto-fixable`)} across ${ctx.files.length} file(s)`,
      );
    },
  );

program
  .command('check')
  .argument('[paths...]', 'files or directories to check', [])
  .option('-c, --config <path>', 'path to .dtlintrc.json')
  .option('--max-warnings <n>', 'fail when warning count exceeds n', '-1')
  .option('--no-baseline', 'ignore an existing .dtlint-baseline.json')
  .description('CI mode: exit 1 when violations at error severity exist')
  .action((paths: string[], opts: { config?: string; maxWarnings: string; baseline: boolean }) => {
    const ctx = setup(paths, opts.config);
    const findings = applyBaseline(scanAll(ctx), ctx, !opts.baseline);
    printHuman(findings, ctx.config);
    const { errors, warnings } = summarize(findings, ctx.config);
    const maxWarnings = parseInt(opts.maxWarnings, 10);
    const warningsExceeded = maxWarnings >= 0 && warnings > maxWarnings;
    if (errors > 0 || warningsExceeded) {
      console.error(
        pc.red(
          `dtlint check failed: ${errors} error(s), ${warnings} warning(s)` +
            (warningsExceeded ? ` (max-warnings=${maxWarnings})` : ''),
        ),
      );
      process.exit(1);
    }
    console.log(pc.green(`dtlint check passed: 0 errors, ${warnings} warning(s)`));
  });

program
  .command('baseline')
  .argument('[paths...]', 'files or directories to snapshot', [])
  .option('-c, --config <path>', 'path to .dtlintrc.json')
  .description('record current violations as accepted debt (.dtlint-baseline.json beside the config)')
  .action((paths: string[], opts: { config?: string }) => {
    const ctx = setup(paths, opts.config);
    const findings = scanAll(ctx);
    const baseline = createBaseline(findings);
    const baselinePath = path.join(ctx.configDir, BASELINE_FILENAME);
    saveBaseline(baseline, baselinePath);
    console.log(
      pc.green(
        `baseline written: ${findings.length} finding(s) recorded in ${path.relative(process.cwd(), baselinePath)}`,
      ),
    );
    console.log(pc.dim('scan/check now report only NEW violations; delete the file to see everything again'));
  });

program
  .command('fix')
  .argument('[paths...]', 'files or directories to fix', [])
  .option('-c, --config <path>', 'path to .dtlintrc.json')
  .option('--dry-run', 'show what would change without writing files')
  .description('apply auto-fixes above the confidence threshold')
  .action((paths: string[], opts: { config?: string; dryRun?: boolean }) => {
    const ctx = setup(paths, opts.config);
    let totalApplied = 0;
    let totalSkipped = 0;
    for (const file of ctx.files) {
      const source = fs.readFileSync(file, 'utf8');
      const findings = scanSource(source, file, ctx.index, ctx.config);
      if (findings.length === 0) continue;
      const { output, applied, skipped } = applyFixes(source, findings);
      totalApplied += applied.length;
      totalSkipped += skipped.length;
      if (applied.length > 0 && !opts.dryRun) fs.writeFileSync(file, output);
      for (const f of applied) {
        console.log(
          `${pc.green(opts.dryRun ? 'would fix' : 'fixed')} ${path.relative(process.cwd(), file)}:${f.line} ${pc.bold(f.rawValue)} → ${pc.cyan(replacementFor(f)!)}`,
        );
      }
    }
    console.log(
      `\n${totalApplied} fix(es) ${opts.dryRun ? 'previewed' : 'applied'}, ${totalSkipped} finding(s) left for manual review (run \`dtlint scan\` to list them)`,
    );
  });

program.parse();
