// Bundle the page into web/dist (one ES module), with Proyección's icon font beside it.
import {build} from 'esbuild';
import {cp, mkdir} from 'node:fs/promises';

const web = new URL('./', import.meta.url);
const dist = new URL('dist/', web);
await mkdir(dist, {recursive: true});
await build({
  entryPoints: [new URL('app.js', web).pathname],
  outfile: new URL('app.js', dist).pathname,
  bundle: true, format: 'esm', target: 'es2022', minify: true, sourcemap: true, legalComments: 'eof',
  logLevel: 'warning',
});
await cp(new URL('index.html', web), new URL('index.html', dist));
await cp(new URL('app.css', web), new URL('app.css', dist));
await cp(new URL('../node_modules/proyeccion/src/assets/', web), new URL('assets/', dist), {recursive: true});
console.error('built web/dist');
