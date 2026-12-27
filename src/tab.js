// Finds the page among the open tabs, so that asking for it again does not open one more.
import { execFile } from 'node:child_process'

const FIND = `ObjC.import('AppKit')
function run([root]) {
  const at = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString(root))
  if (at.isNil()) return 'no'
  const app = Application(ObjC.unwrap(at.path))
  if (!app.running()) return 'no'
  const windows = app.windows()
  for (const w of windows) {
    let urls
    try { urls = w.tabs.url() } catch (e) { continue }
    const i = urls.findIndex(u => u && u.startsWith(root))
    if (i < 0) continue
    try { w.activeTabIndex = i + 1 } catch (e) { w.currentTab = w.tabs[i] } // Safari has other words for it
    w.index = 1; app.activate()
    return 'yes'
  }
  return 'no'
}`
/** Brings the open page to the front. False when there is none, or the browser does not let us look. */
export const showTab = (port, run = execFile) => process.platform !== 'darwin' ? Promise.resolve(false)
  : new Promise(ok => run('osascript', ['-l', 'JavaScript', '-e', FIND, `http://localhost:${port}/`], { timeout: 60_000 }, (e, out) => ok(!e && String(out).trim() === 'yes')))
