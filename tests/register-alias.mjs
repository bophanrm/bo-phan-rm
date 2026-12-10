import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';

const srcRoot = path.resolve(process.cwd(), 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const base = path.join(srcRoot, specifier.slice(2));
      const candidates = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
      ];
      for (const file of candidates) {
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          return nextResolve(pathToFileURL(file).href, context);
        }
      }
    }
    if (specifier.startsWith('.') && context.parentURL) {
      const parentDir = path.dirname(new URL(context.parentURL).pathname);
      const base = path.resolve(parentDir, specifier);
      const candidates = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')];
      for (const file of candidates) {
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          return nextResolve(pathToFileURL(file).href, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
