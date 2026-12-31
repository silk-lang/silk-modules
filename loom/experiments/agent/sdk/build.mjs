import { build } from 'esbuild'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const packages = ['@ui-sdk/core', '@ui-sdk/react', 'react', 'react-dom', 'scheduler']
const licenses = packages.map(name => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8')).join('\n')
const css = existsSync('../style.css') ? readFileSync('../style.css', 'utf8') : ''

for (const [entry, output, title] of [
  ['app.jsx', 'sdk.html', 'Project settings'],
  ['queue.jsx', 'queue.html', 'Release queue'],
]) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
  })
  writeFileSync(output, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · UI SDK</title>
<style>${css}</style>
<script type="text/plain" id="third-party-licenses">${licenses}</script>
</head>
<body class="sdk">
<div id="root"></div>
<script>${outputFiles[0].text}</script>
</body>
</html>\n`)
}
