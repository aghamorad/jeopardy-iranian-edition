import CryptoKit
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

    /// `Web/index.html` inside the app bundle.
    static var indexURL: URL? {
        if let url = Bundle.main.url(
            forResource: "index", withExtension: "html", subdirectory: directory
        ) {
            return url
        }
        // `swift run` during development: the executable lives inside the package,
        // so the build is a couple of levels up from this file.
        let besideSources = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()   // App/
            .deletingLastPathComponent()   // package root
            .appendingPathComponent(directory)
            .appendingPathComponent("index.html")
        return FileManager.default.fileExists(atPath: besideSources.path) ? besideSources : nil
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
        guard let word = message.body as? String else { return }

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

/// True 1-click in-app self-updater for Genius! Iranian Edition (75-Year-Old Rule).
/// - macOS: downloads the universal zip inside the app, verifies SHA-256 when
///   published, unpacks via `ditto`, strips quarantine, atomically swaps the
///   running `.app` with rollback + Trash backup, and relaunches.
/// - iOS: launches the 1-tap SideStore source URL (`sidestore.json`).
final class ShowUpdater: NSObject, WKScriptMessageHandler {
    static let name = "updater"
    weak var webView: WKWebView?

    private static let sideStoreURL = URL(
        string: "sidestore://source?url=https%3A%2F%2Fraw.githubusercontent.com%2Faghamorad%2Fjeopardy-iranian-edition%2Fmain%2Fsidestore.json"
    )!

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        #if os(iOS)
        DispatchQueue.main.async {
            UIApplication.shared.open(Self.sideStoreURL)
            self.notifyWeb(status: "updating", message: "Opening SideStore to update Genius! automatically…")
        }
        #else
        guard let payload = message.body as? [String: Any],
              let urlStr = payload["downloadUrl"] as? String,
              let downloadURL = URL(string: urlStr),
              let assetName = payload["assetName"] as? String else {
            notifyWeb(status: "error", message: "No macOS update package was found for this release.")
            return
        }
        let version = (payload["version"] as? String) ?? ""
        let checksumsURL = (payload["checksumsUrl"] as? String).flatMap(URL.init(string:))

        Task.detached(priority: .userInitiated) { [weak self] in
            await self?.runMacUpdate(
                version: version,
                downloadURL: downloadURL,
                assetName: assetName,
                checksumsURL: checksumsURL
            )
        }
        #endif
    }

    private func notifyWeb(status: String, message: String) {
        guard let jsonData = try? JSONSerialization.data(withJSONObject: ["status": status, "message": message]),
              let jsonStr = String(data: jsonData, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.__geniusUpdateStatus && window.__geniusUpdateStatus(\(jsonStr));", completionHandler: nil)
        }
    }

    #if os(macOS)
    private static func isAllowedReleaseURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased() else { return false }
        if host == "github.com" {
            return url.path.hasPrefix("/aghamorad/jeopardy-iranian-edition/releases/")
        }
        return host == "objects.githubusercontent.com"
            || host == "release-assets.githubusercontent.com"
    }

    private func runMacUpdate(version: String, downloadURL: URL, assetName: String, checksumsURL: URL?) async {
        guard Self.isAllowedReleaseURL(downloadURL),
              (checksumsURL == nil || Self.isAllowedReleaseURL(checksumsURL!)) else {
            notifyWeb(status: "error", message: "Refused untrusted update URL.")
            return
        }
        let targetApp = Bundle.main.bundleURL.standardizedFileURL
        guard targetApp.pathExtension == "app" else {
            notifyWeb(status: "error", message: "In-app replacement only runs from a packaged .app bundle.")
            return
        }
        let parentDir = targetApp.deletingLastPathComponent()
        guard FileManager.default.isWritableFile(atPath: parentDir.path) else {
            notifyWeb(status: "error", message: "Move Genius Iranian Edition.app into Applications first to update automatically.")
            return
        }

        let stageDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("Genius-Update-\(UUID().uuidString)", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: stageDir, withIntermediateDirectories: true)
            let zipURL = stageDir.appendingPathComponent(assetName)
            let extractDir = stageDir.appendingPathComponent("extracted", isDirectory: true)
            try FileManager.default.createDirectory(at: extractDir, withIntermediateDirectories: true)

            notifyWeb(status: "updating", message: "Downloading Genius! v\(version)…")
            var req = URLRequest(url: downloadURL, timeoutInterval: 300)
            req.setValue("Genius-macOS", forHTTPHeaderField: "User-Agent")
            let (tmpZip, resp) = try await URLSession.shared.download(for: req)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                notifyWeb(status: "error", message: "Could not download the update right now.")
                return
            }
            try FileManager.default.moveItem(at: tmpZip, to: zipURL)

            if let checksumsURL {
                notifyWeb(status: "updating", message: "Verifying download integrity (SHA-256)…")
                guard let (sumData, sumResp) = try? await URLSession.shared.data(from: checksumsURL),
                      let sumHTTP = sumResp as? HTTPURLResponse, (200..<300).contains(sumHTTP.statusCode),
                      let sumText = String(data: sumData, encoding: .utf8),
                      let expected = Self.parseExpectedSha256(sumText, assetName: assetName) else {
                    try? FileManager.default.removeItem(at: stageDir)
                    notifyWeb(status: "error", message: "Could not verify SHA-256 checksum; update was aborted safely.")
                    return
                }
                let actual = try Self.sha256Hex(of: zipURL)
                guard actual.lowercased() == expected.lowercased() else {
                    try? FileManager.default.removeItem(at: stageDir)
                    notifyWeb(status: "error", message: "Update failed SHA-256 verification and was discarded.")
                    return
                }
            }

            notifyWeb(status: "updating", message: "Unpacking Genius! v\(version)…")
            let unzip = Process()
            unzip.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
            unzip.arguments = ["-x", "-k", zipURL.path, extractDir.path]
            try unzip.run()
            unzip.waitUntilExit()

            let entries = (try? FileManager.default.contentsOfDirectory(at: extractDir, includingPropertiesForKeys: nil)) ?? []
            guard unzip.terminationStatus == 0,
                  let newApp = entries.first(where: { $0.pathExtension == "app" }),
                  FileManager.default.isExecutableFile(atPath: newApp.appendingPathComponent("Contents/MacOS/JeopardyApp").path) else {
                notifyWeb(status: "error", message: "Downloaded archive did not contain a valid Genius app bundle.")
                return
            }

            let xattr = Process()
            xattr.executableURL = URL(fileURLWithPath: "/usr/bin/xattr")
            xattr.arguments = ["-dr", "com.apple.quarantine", newApp.path]
            try? xattr.run()
            xattr.waitUntilExit()

            let pid = ProcessInfo.processInfo.processIdentifier
            let backupApp = parentDir.appendingPathComponent(".Genius-backup-\(UUID().uuidString).app")
            let scriptURL = stageDir.appendingPathComponent("apply-update.sh")
            let script = """
            #!/bin/sh
            PID=\(pid)
            TARGET=\(Self.shellQuote(targetApp.path))
            BACKUP=\(Self.shellQuote(backupApp.path))
            NEWAPP=\(Self.shellQuote(newApp.path))
            STAGE=\(Self.shellQuote(stageDir.path))
            i=0
            while kill -0 "$PID" 2>/dev/null && [ $i -lt 30 ]; do
              sleep 0.3
              i=$((i+1))
            done
            if [ -e "$TARGET" ]; then
              mv "$TARGET" "$BACKUP" || exit 1
            fi
            if mv "$NEWAPP" "$TARGET"; then
              if [ -e "$BACKUP" ]; then
                mv "$BACKUP" "$HOME/.Trash/Genius-replaced-$(date +%s).app" 2>/dev/null || true
              fi
              open "$TARGET"
            else
              if [ -e "$BACKUP" ]; then mv "$BACKUP" "$TARGET"; fi
            fi
            rm -rf "$STAGE"
            """
            try script.write(to: scriptURL, atomically: true, encoding: .utf8)
            try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: scriptURL.path)

            notifyWeb(status: "restarting", message: "Installing Genius! v\(version) and reopening…")
            let launcher = Process()
            launcher.executableURL = URL(fileURLWithPath: "/bin/sh")
            launcher.arguments = [scriptURL.path]
            launcher.standardInput = FileHandle.nullDevice
            launcher.standardOutput = FileHandle.nullDevice
            launcher.standardError = FileHandle.nullDevice
            try launcher.run()

            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                NSApp.terminate(nil)
            }
        } catch {
            try? FileManager.default.removeItem(at: stageDir)
            notifyWeb(status: "error", message: "Update failed: \(error.localizedDescription)")
        }
    }

    private static func parseExpectedSha256(_ text: String, assetName: String) -> String? {
        for raw in text.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n") {
            let parts = raw.split(whereSeparator: { $0 == " " || $0 == "\t" })
            guard parts.count >= 2 else { continue }
            let hash = String(parts[0]).lowercased()
            let file = String(parts.last!).trimmingCharacters(in: CharacterSet(charactersIn: "*"))
            let base = URL(fileURLWithPath: file).lastPathComponent
            if (file.caseInsensitiveCompare(assetName) == .orderedSame || base.caseInsensitiveCompare(assetName) == .orderedSame),
               hash.count == 64 {
                return hash
            }
        }
        return nil
    }

    private static func sha256Hex(of url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hasher = SHA256()
        while autoreleasepool(invoking: {
            let chunk = handle.readData(ofLength: 1024 * 1024)
            if chunk.isEmpty { return false }
            hasher.update(data: chunk)
            return true
        }) {}
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static func shellQuote(_ path: String) -> String {
        "'" + path.replacingOccurrences(of: "'", with: "'\\''") + "'"
    }
    #endif
}

/// A game show is not a web page. The theme and the host's line start on their own,
/// so the webview must not sit on them waiting for a tap that a native app never
/// asks anybody for.
private func showConfiguration(updater: ShowUpdater) -> WKWebViewConfiguration {
    let configuration = WKWebViewConfiguration()
    configuration.mediaTypesRequiringUserActionForPlayback = []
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
    func makeNSView(context: Context) -> WKWebView {
        let updater = ShowUpdater()
        let view = WKWebView(frame: .zero, configuration: showConfiguration(updater: updater))
        updater.webView = view
        dressStage(view)
        loadShow(into: view)
        return view
    }

    func updateNSView(_ view: WKWebView, context: Context) {}
}
#else
struct ShowWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let updater = ShowUpdater()
        let view = WKWebView(frame: .zero, configuration: showConfiguration(updater: updater))
        updater.webView = view
        dressStage(view)
        loadShow(into: view)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif
