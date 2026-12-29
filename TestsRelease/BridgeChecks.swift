import AppKit
import WebKit

// Hosted, local-only validation. No real update, browser, microphone or game data.
@main
struct BridgeChecks {
    final class Probe: NSObject, WKScriptMessageHandler {
        var verdicts = [String:Bool]()
        func userContentController(_ controller: WKUserContentController, didReceive m: WKScriptMessage) {
            if let label=m.body as? String { verdicts[label]=ShowBridgePolicy.accepts(m) }
        }
    }
    static func main() {
        let app=NSApplication.shared; app.setActivationPolicy(.prohibited)
        guard let index=ShowSource.indexURL, index.path.hasPrefix(FileManager.default.temporaryDirectory.standardizedFileURL.path) || index.path.hasPrefix("/private/tmp/") || index.path.hasPrefix("/tmp/"),
              Bundle.main.bundleIdentifier == "net.example.GeniusBridgeQA" else { exit(2) }
        let p=Probe(), c=WKWebViewConfiguration();c.websiteDataStore = .nonPersistent(); c.userContentController.add(p,name:"qa")
        let view=WKWebView(frame:CGRect(x:0,y:0,width:400,height:300),configuration:c)
        let nav=ShowUpdater();view.navigationDelegate=nav; nav.webView=view
        view.loadFileURL(index,allowingReadAccessTo:index.deletingLastPathComponent())
        let deadline=Date().addingTimeInterval(12)
        while p.verdicts["index"]==nil && Date()<deadline {RunLoop.current.run(until:Date().addingTimeInterval(0.03))}
        guard p.verdicts["index"] == true else {print("GATE: bundled page bridge not accepted",p.verdicts);exit(1)}
        for v in ["2.1.1","12.0.13"] {guard ShowBridgePolicy.release(v)?.absoluteString.hasSuffix("/tag/v"+v)==true else {exit(1)}}
        for v in ["1.0", "1.0.0-beta", "99.01.2", "1.0.0\n"] {guard ShowBridgePolicy.release(v)==nil else {exit(1)}}
        let sibling=index.deletingLastPathComponent().appendingPathComponent("other.html")
        guard !ShowBridgePolicy.localDocument(sibling,index:index) else {exit(1)}
        view.loadFileURL(sibling,allowingReadAccessTo:index.deletingLastPathComponent())
        let until=Date().addingTimeInterval(0.4);while Date()<until { RunLoop.current.run(until:Date().addingTimeInterval(0.03)) }
        guard view.url?.standardizedFileURL.path==index.standardizedFileURL.path, p.verdicts["other"]==nil else {exit(1)}
        print("PASS local WebKit bundled-page action; unrelated navigation refused; release-tag checks; no external actions.")
    }
}
