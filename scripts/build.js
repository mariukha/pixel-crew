// Puts the page into one file, demo.html, which opens with a double click.
import fs from 'node:fs'
const read = f => fs.readFileSync(`public/${f}`, 'utf8')
fs.writeFileSync('demo.html', read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>\n${f === 'words.js' ? 'const ALONE = true\n' : ''}${read(f)}</script>`))
