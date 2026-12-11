import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Preenche o service worker com a lista de arquivos do build (para funcionar offline). */
function precacheManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'academia-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
        );
      const assets = walk(join(outDir, 'assets')).map((f) => relative(outDir, f).split('\\').join('/'));
      const version = createHash('sha1').update(assets.join()).digest('hex').slice(0, 10);
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8')
        .replace('/*__ASSETS__*/ []', JSON.stringify(assets))
        .replace("/*__VERSION__*/ 'dev'", JSON.stringify(version));
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  base: '/academia_boardgame/',
  plugins: [react(), precacheManifest()],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
