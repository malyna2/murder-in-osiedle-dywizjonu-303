// Bundles the server (dist/server.js) and the browser client (dist/public).
import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/public', { recursive: true });
await build({
  entryPoints: ['server/index.ts'], outfile: 'dist/server.js', bundle: true, platform: 'node', format: 'esm', target: 'node22',
  packages: 'external', sourcemap: true,
});
await build({
  entryPoints: ['client/main.ts'], outfile: 'dist/public/client.js', bundle: true, platform: 'browser', format: 'esm', target: 'es2022',
  sourcemap: true, minify: process.env.NODE_ENV === 'production',
});
await cp('client/index.html', 'dist/public/index.html');
await cp('art/sprites', 'dist/public/sprites', { recursive: true });
console.log('build ok');
