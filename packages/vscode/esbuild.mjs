import * as esbuild from 'esbuild';

// Bundle both the client (extension) and the language server into dist/
// so the packaged .vsix is self-contained — vsce does not ship the
// monorepo's hoisted node_modules.
const common = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  sourcemap: true,
  minify: process.argv.includes('--production'),
};

await esbuild.build({
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  external: ['vscode'],
});

// @vue/compiler-sfc inlines consolidate's optional template-engine
// requires; we only use its parse() so these never load at runtime.
const optionalVueTemplateEngines = [
  'velocityjs', 'dustjs-linkedin', 'atpl', 'liquor', 'twig', 'ejs', 'eco',
  'jazz', 'jqtpl', 'hamljs', 'hamlet', 'whiskers', 'haml-coffee', 'hogan.js',
  'templayed', 'handlebars', 'underscore', 'lodash', 'walrus', 'mustache',
  'just', 'ect', 'mote', 'toffee', 'dot', 'bracket-template', 'ractive',
  'htmling', 'babel-core', 'plates', 'react-dom/server', 'react', 'vash',
  'slm', 'marko', 'teacup/lib/express', 'coffee-script', 'squirrelly',
  'twing', 'pug', 'then-pug', 'then-jade',
];

await esbuild.build({
  ...common,
  entryPoints: ['../language-server/src/server.ts'],
  outfile: 'dist/server.js',
  external: optionalVueTemplateEngines,
});

console.log('bundled dist/extension.js + dist/server.js');
