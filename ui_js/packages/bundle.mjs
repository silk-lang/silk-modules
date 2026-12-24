// Run in the application's directory so the original Vite config keeps
// its relative entry points, plugins and workspace dependency resolution.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import silkStylesheets from './vite.mjs';

const require = createRequire(resolve('package.json'));
const { build } = await import(pathToFileURL(require.resolve('vite')));
await build({plugins:[silkStylesheets()]});
