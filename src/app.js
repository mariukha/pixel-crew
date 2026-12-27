// The app for a Mac. It is a folder with a copy of this program and a short script, so nothing has to be compiled.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { home } from './crew.js'

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const ID = 'io.github.mariukha.pixel-crew'
const quote = s => `'${String(s).replaceAll("'", `'\\''`)}'`

/** Shows the room in the notch. The window ends together with this process. */
export const showNotch = (port, key) => spawn('osascript', ['-l', 'JavaScript', path.join(HERE, 'src', 'notch.js')], { env: { ...process.env, PIXEL_CREW_ADDRESS: `http://localhost:${port}/notch.html?key=${key}` }, stdio: ['ignore', 'inherit', 'inherit'] })

/** With the tools that every Mac has. If they fail, the app has the usual icon. */
function icon(picture, to) {
  const set = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-crew-')), 'icon.iconset')
  try {
    fs.mkdirSync(set)
    for (const n of [16, 32, 128, 256, 512]) for (const [size, name] of [[n, `icon_${n}x${n}.png`], [n * 2, `icon_${n}x${n}@2x.png`]]) execFileSync('sips', ['-z', size, size, picture, '--out', path.join(set, name)].map(String), { stdio: 'ignore' })
    execFileSync('iconutil', ['-c', 'icns', set, '-o', to], { stdio: 'ignore' })
  } catch {} finally { fs.rmSync(path.dirname(set), { recursive: true, force: true }) }
}

/** Is this the copy inside the app? */
export const isApp = /\.app[\\/]Contents[\\/]Resources[\\/]?$/.test(path.resolve(HERE))
/** Opens the app when you log in. Without `yes` it tells what is chosen: true, false, or null when you have not said yet. */
export function atLogin(yes, app = path.resolve(HERE, '..', '..'), dir = path.join(os.homedir(), 'Library', 'LaunchAgents')) {
  const file = path.join(dir, `${ID}.plist`), no = path.join(home(), 'no-login')
  if (yes === undefined) return fs.existsSync(file) ? true : fs.existsSync(no) ? false : null
  if (!yes) { fs.rmSync(file, { force: true }); fs.mkdirSync(home(), { recursive: true }); fs.writeFileSync(no, ''); return false }
  fs.rmSync(no, { force: true }); fs.mkdirSync(dir, { recursive: true })
  const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${ID}</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-g</string><string>${xml(app)}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`)
  return true
}

export function makeApp(place = path.join(os.homedir(), 'Applications')) {
  const app = path.join(place, 'Pixel Crew.app'), inside = path.join(app, 'Contents'), files = path.join(inside, 'Resources')
  const { version } = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'))
  if (path.resolve(HERE).startsWith(app + path.sep)) throw new Error('Run this from the folder of Pixel Crew, not from the app')
  fs.rmSync(app, { recursive: true, force: true })
  fs.mkdirSync(path.join(inside, 'MacOS'), { recursive: true }); fs.mkdirSync(files)
  for (const f of ['bin', 'src', 'public', 'package.json', 'LICENSE', 'icon.png']) fs.cpSync(path.join(HERE, f), path.join(files, f), { recursive: true })
  icon(path.join(HERE, 'icon.png'), path.join(files, 'icon.icns'))
  fs.writeFileSync(path.join(inside, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Pixel Crew</string>
<key>CFBundleIdentifier</key><string>${ID}</string>
<key>CFBundleExecutable</key><string>pixel-crew</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>LSUIElement</key><true/>
<key>NSAppleEventsUsageDescription</key><string>To find the page of Pixel Crew among your open tabs, and to bring the window of an agent to the front.</string>
</dict></plist>
`)
  // An app does not get the paths of your terminal, so they are written down: the agents must be found
  fs.writeFileSync(path.join(inside, 'MacOS', 'pixel-crew'), `#!/bin/sh
export PATH=${quote(process.env.PATH ?? '')}:"$PATH"
node=${quote(process.execPath)}
[ -x "$node" ] || node=node
umask 077
cd "$HOME" && exec "$node" "$(dirname "$0")/../Resources/bin/pixel-crew.js" notch > "\${TMPDIR:-/tmp}/pixel-crew.log" 2>&1
`, { mode: 0o755 })
  return app
}
