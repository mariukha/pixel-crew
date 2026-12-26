// The window in the notch of a Mac. macOS runs this file itself: osascript -l JavaScript notch.js, with the address of the page in PIXEL_CREW_ADDRESS
// It is not a part of the server. The window is see-through and stays at the top, the island in it is drawn by public/notch.js.
/* global ObjC, $ */
ObjC.import('AppKit'); ObjC.import('WebKit')

function run([always]) { // `always` keeps it open, to look at it
  // Not on the command line, where other people who use this computer could read its key
  const address = ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('PIXEL_CREW_ADDRESS'))
  const app = $.NSApplication.sharedApplication, W = 700, H = 660
  app.setActivationPolicy(1) // no icon in the Dock
  ObjC.registerSubclass({ name: 'CrewPanel', superclass: 'NSPanel', methods: { canBecomeKeyWindow: { types: ['bool', []], implementation: () => true } } })

  // Without this menu the keys for copying and pasting do nothing
  const bar = $.NSMenu.alloc.init, item = $.NSMenuItem.alloc.init, edit = $.NSMenu.alloc.initWithTitle('Edit')
  for (const [title, does, key] of [['Undo', 'undo:', 'z'], ['Cut', 'cut:', 'x'], ['Copy', 'copy:', 'c'], ['Paste', 'paste:', 'v'], ['Select All', 'selectAll:', 'a']]) edit.addItemWithTitleActionKeyEquivalent(title, does, key)
  item.setSubmenu(edit); bar.addItem(item); app.setMainMenu(bar)

  /** The screen with a notch, or else the main one. */
  const find = () => {
    const all = $.NSScreen.screens, list = []
    for (let i = 0; i < all.count; i++) list.push(all.objectAtIndex(i))
    const s = list.find(s => s.safeAreaInsets.top > 0) ?? list[0]
    if (!s) return null
    const f = s.frame, top = s.safeAreaInsets.top
    return { x: f.origin.x + f.size.width / 2, y: f.origin.y + f.size.height, nw: top ? f.size.width - s.auxiliaryTopLeftArea.size.width - s.auxiliaryTopRightArea.size.width : 0, nh: top || Math.max(24, f.size.height - s.visibleFrame.size.height - (s.visibleFrame.origin.y - f.origin.y)) }
  }
  let at = find()
  const box = () => $.NSMakeRect(at.x - W / 2, at.y - H, W, H)
  const panel = $.CrewPanel.alloc.initWithContentRectStyleMaskBackingDefer(box(), 128, 2, false) // 128: does not take the focus from your program
  panel.setLevel(27); panel.setCollectionBehavior(1 | 16 | 64 | 256) // over the menu bar, on every desktop
  panel.setOpaque(false); panel.setBackgroundColor($.NSColor.clearColor); panel.setHasShadow(false)
  panel.setHidesOnDeactivate(false); panel.setIgnoresMouseEvents(true); panel.setReleasedWhenClosed(false); panel.setAcceptsMouseMovedEvents(true)
  const web = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, W, H), $.WKWebViewConfiguration.alloc.init)
  web.setValueForKey($.NSNumber.numberWithBool(false), 'drawsBackground')
  panel.setContentView(web)
  const show = () => web.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(`${address}&w=${Math.round(at.nw)}&h=${Math.round(at.nh)}`)))
  show(); panel.orderFrontRegardless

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
    const over = always || Math.abs(m.x - at.x) <= w && m.y >= at.y - h && m.y <= at.y + 1, pressed = $.NSEvent.pressedMouseButtons > 0
    // While you are writing it stays open, until you click somewhere else
    const want = over || (open && page.hold && !pressed)
    if (want === open) { since = 0; return }
    if (++since < (open ? 4 : 2)) return
    open = want; since = 0
    panel.setIgnoresMouseEvents(!open)
    // Only the part after # changes, so the page stays and is told about it
    web.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(`${ObjC.unwrap(web.URL.absoluteString).split('#')[0]}#${open ? 'open' : ''}`)))
  }
  ObjC.registerSubclass({ name: 'CrewClock', methods: { 'tick:': { types: ['void', ['id']], implementation: () => { try { tick() } catch (e) { console.log(e) } } } } })
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(.1, $.CrewClock.alloc.init, 'tick:', $(), true)
  app.run
}
