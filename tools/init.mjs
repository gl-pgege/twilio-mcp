import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const [scope, name = scope] = process.argv.slice(2);

if (!scope || !/^[a-z][a-z0-9-]*$/.test(scope)) {
  console.error('Usage: node tools/init.mjs <scope> [project-name]');
  process.exit(1);
}

const root = join(fileURLToPath(import.meta.url), '..', '..');
const self = fileURLToPath(import.meta.url);
const skipDirs = new Set([
  'node_modules',
  '.git',
  '.yarn',
  '.nx',
  'dist',
  'generated',
  'migrations',
]);
const textExtensions = new Set([
  '.json',
  '.ts',
  '.tsx',
  '.md',
  '.yml',
  '.mjs',
  '.html',
  '.css',
  '.lock',
  '.example',
]);

const replacements = [
  ['@app/', `@${scope}/`],
  ['fullstack-template', name],
  ['app-infra', `${name}-infra`],
];

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return skipDirs.has(entry) ? [] : walk(path);
    return path === self ? [] : [path];
  });

const isText = (path) => textExtensions.has(path.slice(path.lastIndexOf('.')));

let changed = 0;
for (const path of walk(root).filter(isText)) {
  const original = readFileSync(path, 'utf8');
  const updated = replacements.reduce((text, [from, to]) => text.replaceAll(from, to), original);
  if (updated !== original) {
    writeFileSync(path, updated);
    changed += 1;
    console.log(`updated ${relative(root, path)}`);
  }
}

console.log(`\n${changed} files updated. Next: yarn install && yarn start`);
