import SwiftUI
import WebKit
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// The show exists once, as the web build, and both apps are a window onto it.
/// Nothing below decides how anything looks or sounds — it finds the build in the
/// bundle, hands it to a webview, and gets out of the way.
enum ShowSource {
    static let directory = "Web"

    /// The packaged resource does not move while the app runs; an incoming
    /// bridge message need not find it again.
    private static let bundledIndexURL = Bundle.main.url(
        forResource: "index", withExtension: "html", subdirectory: directory
    )

    static var indexURL: URL? {
        if let bundledIndexURL { return bundledIndexURL }
        // `swift run` during development: the executable lives inside the package,
        // so the build is a couple of levels up from this file.
#if DEBUG
        guard Bundle.main.bundleURL.pathExtension != "app" else { return nil }
        let besideSources = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()   // App/
            .deletingLastPathComponent()   // package root
            .appendingPathComponent(directory)
            .appendingPathComponent("index.html")
        return FileManager.default.fileExists(atPath: besideSources.path) ? besideSources : nil
#else
        return nil
#endif
    }
}

// A native action belongs only to the exact bundled game document, never a
// frame or a navigated web page. A different fragment is still the same file.
enum ShowBridgePolicy {
    static func localDocument(_ url: URL?, index: URL?) -> Bool {
        guard let url, url.isFileURL, let index, index.isFileURL else { return false }
        return url.standardizedFileURL.path == index.standardizedFileURL.path
    }
    static func accepts(_ message: WKScriptMessage) -> Bool {
        message.frameInfo.isMainFrame &&
            localDocument(message.frameInfo.request.url, index: ShowSource.indexURL) &&
            localDocument(message.webView?.url, index: ShowSource.indexURL)
    }
    static func release(_ version: String) -> URL? {
        guard version.range(of: #"^(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}$"#,
                            options: .regularExpression) != nil,
              version.unicodeScalars.allSatisfy({ (48...57).contains($0.value) || $0.value == 46 })
        else { return nil }
        return URL(string: "https://github.com/aghamorad/jeopardy-iranian-edition/releases/tag/v" + version)
    }
}

/// The one sense the show cannot reach from inside a web page. No Safari on any
/// version of iOS has a Vibration API, so a buzz the page has already decided to
/// feel arrives here as a word instead, and this answers it with the platform's own
/// feedback generator.
///
/// Deliberately vocabulary-free: it knows which words exist but not what a buzz is.
/// The page still decides what a player should feel and when — the shell only knows
/// how to say it.
///
/// On a Mac there is nothing to say it with beyond a tick, and `NSHapticFeedbackManager`
/// silently does nothing on hardware without a Force Touch trackpad.
final class ShowHaptics: NSObject, WKScriptMessageHandler {
    static let name = "haptics"

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard ShowBridgePolicy.accepts(message), let word = message.body as? String else { return }

        #if os(iOS)
        switch word {
        case "take":
            // A thumb landing on the plate, and the heaviest thing the game says.
            UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
        case "beat":
            // Somebody else got there first. Light, and gone.
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case "foul":
            // Jumped the lamp. The notification generator's error is the only
            // pattern on the platform that reads as a refusal rather than a touch.
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        default:
            UIImpactFeedbackGenerator(style: .light).impactOccurred(intensity: 0.6)
        }
        #else
        NSHapticFeedbackManager.defaultPerformer.perform(.generic, performanceTime: .now)
        #endif
    }
}

/// The other sense the show cannot reach from inside a web page: the system browser.
/// The app is a single webview with no chrome — no address bar, no back button — so
/// a link followed in place would replace the game with a web page and strand the
/// player there. An address handed over here opens outside the show instead.
///
/// Vocabulary-free in the same way the haptics handler is: the page decides what is
/// worth linking to, the shell only knows how to leave. Only http and https are
/// passed on, so a page that asked for `file://` or a script URL gets nothing.
final class ShowLinks: NSObject, WKScriptMessageHandler {
    static let name = "links"

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard
            ShowBridgePolicy.accepts(message),
            let text = message.body as? String,
            let url = URL(string: text),
            let scheme = url.scheme?.lowercased(),
            scheme == "http" || scheme == "https"
        else { return }

        #if os(macOS)
        NSWorkspace.shared.open(url)
        #else
        UIApplication.shared.open(url)
        #endif
    }
}

/// A system handoff, not an installer. The local game supplies a version,
/// never a download URL or a file path; the existing installation is untouched.
final class ShowUpdater: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    static let name = "updater"
    weak var webView: WKWebView?
    private static let sideStore = URL(string: "sidestore://source?url=https%3A%2F%2Fraw.githubusercontent.com%2Faghamorad%2Fjeopardy-iranian-edition%2Fmain%2Fsidestore.json")!
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = ShowBridgePolicy.localDocument(action.request.url, index: ShowSource.indexURL)
        decisionHandler(local || action.request.url?.absoluteString == "about:blank" ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard ShowBridgePolicy.accepts(message), let version = message.body as? String,
              let release = ShowBridgePolicy.release(version) else { return }
        #if os(iOS)
        UIApplication.shared.open(Self.sideStore, options: [:]) { [weak self] accepted in
            if !accepted {
                UIApplication.shared.open(release, options: [:]) { ok in
                    self?.notify(ok ? "Opened the official release page." : "Could not open SideStore or the release page.")
                }
            } else { self?.notify("Opened SideStore. Review the update there.") }
        }
        #else
        notify(NSWorkspace.shared.open(release) ? "Opened the official release page. Your app is unchanged." : "Could not open the release page.")
        #endif
    }
    private func notify(_ message: String) {
        guard let view = webView, ShowBridgePolicy.localDocument(view.url, index: ShowSource.indexURL) else { return }
        view.callAsyncJavaScript("if(window.__geniusUpdateStatus) window.__geniusUpdateStatus({message:status});",
                                 arguments: ["status": message], in: nil, in: .page){ _ in }
    }
}

/// A game show is not a web page. The theme and the host's line start on their own,
/// so the webview must not sit on them waiting for a tap that a native app never
/// asks anybody for.
private func showConfiguration(updater: ShowUpdater) -> WKWebViewConfiguration {
    let configuration = WKWebViewConfiguration()
    configuration.mediaTypesRequiringUserActionForPlayback = .all
    configuration.userContentController.add(ShowHaptics(), name: ShowHaptics.name)
    configuration.userContentController.add(ShowLinks(), name: ShowLinks.name)
    configuration.userContentController.add(updater, name: ShowUpdater.name)
    #if os(iOS)
    configuration.allowsInlineMediaPlayback = true
    configuration.allowsPictureInPictureMediaPlayback = false
    #endif
    return configuration
}

/// A stage, not a document: no bouncing, no zooming, no back-swipe.
private func dressStage(_ view: WKWebView) {
    view.allowsBackForwardNavigationGestures = false
    view.allowsLinkPreview = false
    #if os(macOS)
    view.allowsMagnification = false
    view.underPageBackgroundColor = .black
    view.enclosingScrollView?.drawsBackground = false
    #else
    view.scrollView.isScrollEnabled = false
    view.scrollView.bounces = false
    view.isOpaque = false
    view.backgroundColor = .black
    #endif
}

private func loadShow(into view: WKWebView) {
    guard let index = ShowSource.indexURL else {
        view.loadHTMLString(
            """
            <body style="margin:0;background:#000;color:#f4f1ea;\
            font:16px -apple-system,system-ui;display:grid;place-items:center;height:100vh">
            The show is missing from this build.
            </body>
            """,
            baseURL: nil
        )
        return
    }
    view.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
}

#if os(macOS)
struct ShowWebView: NSViewRepresentable {
    // A caller can isolate its website data without changing how the stage is built.
    var websiteDataStore: WKWebsiteDataStore? = nil

    func makeNSView(context: Context) -> WKWebView {
        let updater = ShowUpdater()
        let configuration = showConfiguration(updater: updater)
        if let websiteDataStore { configuration.websiteDataStore = websiteDataStore }
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = updater
        updater.webView = view
        dressStage(view)
        loadShow(into: view)
        return view
    }

    func updateNSView(_ view: WKWebView, context: Context) {}

    static func dismantleNSView(_ view: WKWebView, coordinator: ()) {
        // WebKit can outlive its NSView. Release just the handlers this wrapper
        // registered when SwiftUI actually discards the stage, not on minimize.
        let controller = view.configuration.userContentController
        for name in [ShowHaptics.name, ShowLinks.name, ShowUpdater.name] {
            controller.removeScriptMessageHandler(forName: name)
        }
        view.navigationDelegate = nil
    }
}
#else
struct ShowWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let updater = ShowUpdater()
        let view = WKWebView(frame: .zero, configuration: showConfiguration(updater: updater))
        view.navigationDelegate = updater
        updater.webView = view
        dressStage(view)
        loadShow(into: view)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif
