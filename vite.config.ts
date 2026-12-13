import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Base path. GitHub Pages serves a project site from /<repo-name>/, so production builds default to
 * /iron-spark/. The deploy workflow passes BASE_PATH explicitly; set BASE_PATH=./ (or /) to host elsewhere.
 */
const PAGES_BASE = '/iron-spark/';
const APP_VERSION: string = JSON.parse(readFileSync('package.json', 'utf8')).version;

/**
 * Writes dist/sw.js after the build with the exact list of output files, so the whole game
 * (code, icons, manifest) is precached on first load and then works offline.
 * The cache name is a hash of every file, so each deploy installs a fresh cache and drops the old one.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'iron-spark-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else if (f !== 'sw.js') files.push(p);
        }
      };
      walk(outDir);
      const hash = createHash('sha256');
      const urls = files.map((p) => {
        hash.update(readFileSync(p));
        return './' + relative(outDir, p).split('\\').join('/');
      });
      urls.unshift('./');
      // app version + content hash: bumping package.json "version" always forces a fresh cache on installed phones
      const version = `v${APP_VERSION}-${hash.digest('hex').slice(0, 12)}`;
      const sw = readFileSync('src/sw-template.js', 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(urls));
      writeFileSync(join(outDir, 'sw.js'), sw);
      console.log(`sw.js: ${urls.length} files precached (cache ${version})`);
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  base: process.env.BASE_PATH ?? (command === 'build' || isPreview ? PAGES_BASE : '/'),
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { host: true },
  plugins: [serviceWorker()],
}));
