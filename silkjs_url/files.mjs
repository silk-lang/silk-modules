import { writeFileSync, readFileSync, appendFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath, fileURLToPathBuffer } from 'node:url';
import { dirname } from 'node:path';
const file = pathToFileURL(process.argv[2]);
const dir = pathToFileURL(dirname(process.argv[2]) + '/');
console.log(JSON.stringify([fileURLToPath(file) === process.argv[2], fileURLToPathBuffer(file).toString() === process.argv[2]]));
writeFileSync(file, 'hello');
appendFileSync(file, ' world');
console.log(JSON.stringify([readFileSync(file, 'utf8'), await readFile(file,'utf8'), statSync(file).size, existsSync(file), existsSync(new URL('https://example.org'))]));
console.log(JSON.stringify(readdirSync(dir).sort()));
console.log(JSON.stringify([fileURLToPath(import.meta.url) === import.meta.filename,
  dirname(import.meta.filename) === import.meta.dirname, import.meta.resolve('node:path'),
  import.meta.resolve('./data.json') === new URL('./data.json', import.meta.url).href, import.meta.main]));
