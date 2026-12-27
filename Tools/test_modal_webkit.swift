// Local, off-screen macOS WKWebView smoke test of the actual web bundle.
// swiftc -parse-as-library Tools/test_modal_webkit.swift -o /tmp/genius-wk-ui
// /tmp/genius-wk-ui /path/to/Web/index.html
// No visible window, saved login, internet access, external service, or sound.
import AppKit
import WebKit

@main @MainActor
struct ModalSmoke {
    struct Failure: Error, CustomStringConvertible {
        let description: String
        init(_ text: String) { description = text }
    }

    static func main() async {
        _ = NSApplication.shared.setActivationPolicy(.prohibited)
        guard CommandLine.arguments.count == 3 else { fputs("Pass Web/index.html and Tools/silent_fixture.js\n", stderr); exit(2) }
        let url = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("genius-wk-ui-\(UUID().uuidString)")
        do {
            try FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: false)
            defer { try? FileManager.default.removeItem(at: tmp) }
            let store = WKContentRuleListStore(url: tmp)!
            let rule = try await store.compileContentRuleList(forIdentifier: "offline",
                encodedContentRuleList: #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]"#)
            var failures = 0, passed = 0
            for (lang, width, height) in [("en", 1120, 800), ("fa", 320, 568)] {
                let c = WKWebViewConfiguration()
                c.websiteDataStore = .nonPersistent()
                c.userContentController.add(rule!)
                c.userContentController.addUserScript(WKUserScript(
                    source: "window.__testTimers=new Map();const nativeSet=window.setInterval.bind(window),nativeClear=window.clearInterval.bind(window);window.setInterval=(cb,ms,...a)=>{const id=nativeSet(cb,ms,...a);if(ms===1000)window.__testTimers.set(id,()=>cb(...a));return id;};window.clearInterval=id=>{window.__testTimers.delete(id);nativeClear(id);};window.__mediaAttempts=0;HTMLMediaElement.prototype.play=()=>{window.__mediaAttempts++;return Promise.reject(Error('No playback'));};for(const k of ['Audio','AudioContext','webkitAudioContext']){try{window[k]=class{constructor(){window.__mediaAttempts++;throw Error('No media API');}};}catch(e){}}",
                    injectionTime: .atDocumentStart, forMainFrameOnly: true))
                let view = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: c)
                view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
                func js(_ script: String) async throws -> Any? { try await view.evaluateJavaScript(script) }
                func yes(_ script: String) async throws -> Bool { try await js(script) as? Bool == true }
                func check(_ label: String, _ script: String) async throws {
                    let ok = try await yes(script)
                    print("\(ok ? "PASS" : "FAIL") macOS WebKit \(lang) \(width)×\(height) \(label)")
                    if ok { passed += 1 } else { failures += 1 }
                }
                var loaded = false
                for _ in 0..<120 {
                    if (try? await yes("!!document.querySelector('#screen-front.is-active')")) == true { loaded = true; break }
                    try await Task.sleep(nanoseconds: 100_000_000)
                }
                guard loaded else { throw Failure("WebKit failed to boot \(url.lastPathComponent)") }
                _ = try await js("document.querySelector('#lang-\(lang)').click(); document.querySelector('#foot-main button').click(); document.querySelector('#splash-enter').click(); document.querySelector('#open-settings').click(); true")
                try await check("announced title and focus inside settings", "document.activeElement.id === 'settings-panel-title' && document.querySelector('#settings-panel').getAttribute('aria-labelledby') === document.activeElement.id")
                try await check("settings fit available width", "(()=>{let c=document.querySelector('#settings-panel .overlay-card');return c.clientWidth>150 && c.clientWidth+1>=c.scrollWidth && getComputedStyle(c.querySelector('.overlay-row')).flexDirection==='column'})()")
                let dimensions = try await js("JSON.stringify((()=>{const c=document.querySelector('#settings-panel .overlay-card'),r=c.getBoundingClientRect();return {card:[c.clientWidth,c.scrollWidth,r.x,r.width],row:getComputedStyle(c.querySelector('.overlay-row')).flexDirection,off:[...c.querySelectorAll('*')].map(e=>[e.id||e.className,e.getBoundingClientRect()]).filter(p=>p[1].left<r.left-1||p[1].right>r.right+1).map(p=>[p[0],Math.round(p[1].left),Math.round(p[1].right)])}})())")
                print("Settings geometry: \(dimensions ?? "")")
                _ = try await js("document.querySelector('#settings-update').click(); true")
                try await check("only child dialog visible", "[...document.querySelectorAll('.overlay:not([hidden])')].map(e=>e.id).join(',')==='update-panel'")
                try await check("first back returns to Version in Settings", "window.JeopardyBack() && document.activeElement.id === 'settings-update' && document.querySelector('#update-panel').hidden")
                try await check("second back returns to original launcher", "window.JeopardyBack() && document.activeElement.id === 'open-settings' && !document.querySelector('.overlay:not([hidden])') && !document.querySelector('#screen-lobby').inert")
                let fixtureURL=URL(fileURLWithPath:CommandLine.arguments[2])
                _ = try await js(String(contentsOf:fixtureURL,encoding:.utf8))
                _ = try await js("window.__fixtureStatus='pending'; window.silentGameFixture().then(x=>window.__fixtureStatus=x,e=>window.__fixtureStatus='FAIL: '+String(e)); true")
                var r = "pending"
                for _ in 0..<500 {
                    r = try await js("window.__fixtureStatus") as? String ?? "invalid"
                    if r != "pending" { break }
                    try await Task.sleep(nanoseconds: 100_000_000)
                }
                guard r.hasPrefix("PASS:") else { throw Failure("No matched game receipt: "+r) }
                print(r); passed += 1
                view.stopLoading()
            }
            print("\(passed) passed; \(failures) failed.")
            if failures != 0 { throw Failure("\(failures) assertions failed") }
        } catch { fputs("\(error)\n", stderr); exit(1) }
    }
}
