// The window of the system where you choose a folder.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Level 8 keeps the window over all others, because the one who asked for it is the browser
const MAC = `ObjC.import('AppKit')
function run([from, question]) {
  const app = $.NSApplication.sharedApplication, panel = $.NSOpenPanel.openPanel
  app.setActivationPolicy(1)
  panel.setCanChooseDirectories(true); panel.setCanChooseFiles(false); panel.setCanCreateDirectories(true)
  panel.setMessage($(question)); panel.setDirectoryURL($.NSURL.fileURLWithPath($(from))); panel.setLevel(8)
  app.activateIgnoringOtherApps(true)
  return panel.runModal === 1 ? ObjC.unwrap(panel.URL.path) : ''
}`

/** The program that asks, with its arguments. `from` is the folder to begin with. */
export function chooser(from, prompt, platform = process.platform) {
  // The folder and the words are given as arguments, so nothing in them can become a part of the script
  if (platform === 'darwin') return ['osascript', ['-l', 'JavaScript', '-e', MAC, from, prompt]]
  if (platform === 'win32') return ['powershell', ['-NoProfile', '-STA', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.SelectedPath=$env:CREW_FROM; $d.Description=$env:CREW_WORDS; if($d.ShowDialog((New-Object System.Windows.Forms.Form -Property @{TopMost=$true})) -eq 'OK'){$d.SelectedPath}"]]
  return ['zenity', ['--file-selection', '--directory', `--title=${prompt}`, `--filename=${from}/`]]
}
let open = null
/** The chosen folder, or null when you changed your mind. */
export function chooseFolder(from, prompt, run = execFile) {
  open?.kill() // one window is enough
  let place = path.resolve(String(from || '~').replace(/^~(?=$|[\\/])/, os.homedir()))
  while (!fs.statSync(place, { throwIfNoEntry: false })?.isDirectory()) { const up = path.dirname(place); if (up === place) { place = os.homedir(); break } place = up }
  const [bin, args] = chooser(place, prompt)
  return new Promise((ok, no) => {
    const mine = open = run(bin, args, { timeout: 600_000, env: { ...process.env, CREW_FROM: place, CREW_WORDS: prompt } }, (e, out, err) => {
      if (open === mine) open = null
      if (e?.code === 'ENOENT') return no(Object.assign(new Error('This computer has no window for choosing a folder. Write it by hand'), { code: 501 }))
      if (e && !e.killed && err && process.platform === 'darwin') return no(Object.assign(new Error(String(err).trim().slice(0, 200)), { code: 500 }))
      const found = String(out ?? '').trim()
      ok(found ? found.length > 1 ? found.replace(/\/$/, '') : found : null)
    })
  })
}
