// The window in the notch of a Mac. macOS runs this file itself: osascript -l JavaScript notch.js, with the address of the page in PIXEL_CREW_ADDRESS
// It is not a part of the server. The window is see-through and stays at the top, the island in it is drawn by public/notch.js.
/* global ObjC, $ */
ObjC.import('AppKit'); ObjC.import('WebKit'); ObjC.import('CoreGraphics')

function run([always]) { // `always` keeps it open, to look at it
  // Not on the command line, where other people who use this computer could read its key
  const address = ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('PIXEL_CREW_ADDRESS'))
  const app = $.NSApplication.sharedApplication, W = 700, H = 440
  app.setActivationPolicy(1) // no icon in the Dock
  /** The screen with a notch, or else the main one. */
  const find = () => {
    const all = $.NSScreen.screens, list = []
    for (let i = 0; i < all.count; i++) list.push(all.objectAtIndex(i))
    const s = list.find(s => s.safeAreaInsets.top > 0) ?? list[0]
    if (!s) return null
    const f = s.frame, top = s.safeAreaInsets.top
    // left, top, w and h are where the lists of windows have this screen: they count from the top of the first one
    return { left: f.origin.x, top: list[0].frame.size.height - f.origin.y - f.size.height, w: f.size.width, h: f.size.height,
      x: f.origin.x + f.size.width / 2, y: f.origin.y + f.size.height, nw: top ? f.size.width - s.auxiliaryTopLeftArea.size.width - s.auxiliaryTopRightArea.size.width : 0, nh: top || Math.max(24, f.size.height - s.visibleFrame.size.height - (s.visibleFrame.origin.y - f.origin.y)) }
  }
  let at = find()
  const box = () => $.NSMakeRect(at.x - W / 2, at.y - H, W, H)
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(box(), 128, 2, false) // 128: does not take the focus from your program
  panel.setLevel(27); panel.setCollectionBehavior(1 | 16 | 64 | 256) // over the menu bar, on every desktop
  panel.setOpaque(false); panel.setBackgroundColor($.NSColor.clearColor); panel.setHasShadow(false)
  panel.setHidesOnDeactivate(false); panel.setIgnoresMouseEvents(true); panel.setReleasedWhenClosed(false); panel.setAcceptsMouseMovedEvents(true)
  const web = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, W, H), $.WKWebViewConfiguration.alloc.init)
  web.setValueForKey($.NSNumber.numberWithBool(false), 'drawsBackground')
  panel.setContentView(web)
  const show = () => web.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(`${address}&w=${Math.round(at.nw)}&h=${Math.round(at.nh)}`)))
  show(); panel.orderFrontRegardless

  // While you swipe from one desktop to another the island is away. macOS does not tell about the swipe,
  // but the backgrounds of both desktops are on the screen then, and they move.
  let away = false, two = false, seen = -1
  const NEAR = 8 // the last pixels take half a second, and nobody sees them
  const look = () => {
    const all = $.CGWindowListCopyWindowInfo(1, 0), places = {}
    for (let i = 0; i < all.count; i++) {
      const w = all.objectAtIndex(i), layer = w.objectForKey('kCGWindowLayer').intValue
      if (layer > -1e9) continue // only backgrounds lie so deep
      const b = ObjC.deepUnwrap(w.objectForKey('kCGWindowBounds'))
      if (b.Width === at.w && b.Height === at.h && b.Y === at.top && Math.abs(b.X - at.left) < at.w * 1.2) (places[layer] ??= []).push(Math.round(b.X - at.left))
    }
    // Some backgrounds never move. One of each desktop, side by side, are those that do
    const pairs = Object.values(places).filter(x => new Set(x).size > 1)
    two = pairs.length > 0
    return pairs.some(x => !x.some(v => Math.abs(v) <= NEAR))
  }
  const slide = () => {
    // To count the windows costs next to nothing, so they are looked at only when their number changes, and during a swipe
    const list = $.CGWindowListCreate(1, 0), count = $.CFArrayGetCount(list)
    $.CFRelease(list)
    if (count === seen && !two) return
    seen = count
    const now = look()
    if (now === away) return
    away = now
    if (away) panel.setAlphaValue(0); else panel.animator.setAlphaValue(1)
  }

  let open = false, since = 0, n = 0
  const tick = () => {
    n++
    const m = $.NSEvent.mouseLocation
    // Far away from it there is nothing to do, apart from a look now and then
    if (!open && !always && m.y < at.y - 80 && n % 10) return
    let page = {}
    try { page = JSON.parse(ObjC.unwrap(web.title) || '{}') } catch (e) {}
    if (page.w === undefined) return // not loaded yet
    if (page.gone) return app.terminate(null)
    if (n % 30 === 0) { // another screen, or another size of it
      const now = find()
      if (now && JSON.stringify(now) !== JSON.stringify(at)) { at = now; panel.setFrameDisplay(box(), true); show() }
      panel.orderFrontRegardless
    }
    const w = (page.w || 120) / 2 + (open ? 14 : 0), h = (page.h || at.nh) + (open ? 14 : 0)
    const want = Boolean(always) || (Math.abs(m.x - at.x) <= w && m.y >= at.y - h && m.y <= at.y + 1)
    if (want === open) { since = 0; return }
    if (++since < (open ? 4 : 2)) return
    open = want; since = 0
    panel.setIgnoresMouseEvents(!open)
    // Only the part after # changes, so the page stays and is told about it
    web.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(`${ObjC.unwrap(web.URL.absoluteString).split('#')[0]}#${open ? 'open' : ''}`)))
  }
  ObjC.registerSubclass({ name: 'CrewClock', methods: { 'tick:': { types: ['void', ['id']], implementation: () => { try { tick() } catch (e) { console.log(e) } } } } })
  try {
    for (const [name, types] of [['CGWindowListCreate', ['void *', ['unsigned int', 'unsigned int']]], ['CGWindowListCopyWindowInfo', ['id', ['unsigned int', 'unsigned int']]], ['CFArrayGetCount', ['long', ['void *']]], ['CFRelease', ['void', ['void *']]]]) ObjC.bindFunction(name, types)
    slide()
    ObjC.registerSubclass({ name: 'CrewSwipe', methods: { 'tick:': { types: ['void', ['id']], implementation: () => { try { slide() } catch (e) {} } } } })
    if (!always) $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(.05, $.CrewSwipe.alloc.init, 'tick:', $(), true)
  } catch (e) { console.log(`The island stays during a swipe: ${e}`) }
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(.1, $.CrewClock.alloc.init, 'tick:', $(), true)
  app.run
}
