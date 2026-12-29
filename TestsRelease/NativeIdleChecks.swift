import AppKit
import Darwin
import SwiftUI
import WebKit

// Silent fixture only. Keep the fixture offscreen and never start the real app.
@main
struct NativeIdleChecks {
    struct Usage {
        let footprint: UInt64
        let cpuTicks: UInt64
        init?(_ pid: Int32) {
            var r = rusage_info_v2()
            guard pid > 0, withUnsafeMutablePointer(to: &r, { ptr in
                ptr.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) {
                    proc_pid_rusage(pid, RUSAGE_INFO_V2, $0)
                }
            }) == 0 else { return nil }
            footprint = r.ri_phys_footprint
            cpuTicks = r.ri_user_time + r.ri_system_time
        }
    }
    static let timebase: mach_timebase_info_data_t = {
        var info = mach_timebase_info_data_t()
        precondition(mach_timebase_info(&info) == KERN_SUCCESS && info.denom != 0)
        return info
    }()
    static func cpuSeconds(_ ticks: UInt64) -> Double {
        Double(ticks) * Double(timebase.numer) / Double(timebase.denom) / 1e9
    }
    static func posixSelfCPU() -> Double {
        var r = rusage()
        precondition(getrusage(RUSAGE_SELF, &r) == 0)
        func seconds(_ t: timeval) -> Double { Double(t.tv_sec) + Double(t.tv_usec) / 1e6 }
        return seconds(r.ru_utime) + seconds(r.ru_stime)
    }
    // A non-idle POSIX reference is essential: a missing Mach-timebase factor
    // produces plausible-looking idle percentages that are wrong on Apple silicon.
    static func verifyCounters() {
        let p0 = posixSelfCPU()
        guard let before = Usage(getpid()) else { fatalError("no own proc counters") }
        let deadline = ProcessInfo.processInfo.systemUptime + 0.12
        repeat { _ = getpid() } while ProcessInfo.processInfo.systemUptime < deadline
        guard let after = Usage(getpid()) else { fatalError("no own proc counters") }
        let measured = cpuSeconds(after.cpuTicks - before.cpuTicks)
        let posix = posixSelfCPU() - p0
        print(String(format: "timebase=%u/%u probeCPU=%.6fs posixCPU=%.6fs",
                     timebase.numer, timebase.denom, measured, posix))
        precondition(posix > 0 && abs(measured - posix) < max(0.002, 0.05 * posix),
                     "CPU tick conversion did not match POSIX getrusage")
    }
    final class References {
        weak var window: NSWindow?
        weak var view: WKWebView?
        weak var updater: ShowUpdater?
        var allReleased: Bool { window == nil && view == nil && updater == nil }
    }
    @MainActor static func pump(_ seconds: Double) {
        let until = ProcessInfo.processInfo.systemUptime + seconds
        repeat {
            autoreleasepool {
                RunLoop.main.run(until: Date(timeIntervalSinceNow: max(0, until - ProcessInfo.processInfo.systemUptime)))
            }
        } while ProcessInfo.processInfo.systemUptime < until
    }
    @MainActor static func find(_ root: NSView) -> WKWebView? {
        if let view = root as? WKWebView { return view }
        return root.subviews.lazy.compactMap { find($0) }.first
    }
    static func report(_ label: String, _ a: Usage?, _ b: Usage?, _ duration: Double) {
        guard let a, let b else { print("\(label) unavailable"); return }
        let ticks = b.cpuTicks - a.cpuTicks
        let percent = cpuSeconds(ticks) / duration * 100
        print(String(format: "%@ startMiB=%.2f endMiB=%.2f cpuPct=%.3f elapsed=%.3f cpuTicks=%llu", label,
                     Double(a.footprint)/1_048_576, Double(b.footprint)/1_048_576, percent, duration, ticks))
    }
    @MainActor static func openAndClose(_ cycle: Int, index: URL) -> References {
        let refs = References()
        autoreleasepool {
            let frame = CGRect(x: 0, y: 0, width: 640, height: 360)
            let window = NSWindow(contentRect: frame, styleMask: [.titled,.closable],
                                  backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            let host = NSHostingView(rootView: ShowWebView(websiteDataStore: .nonPersistent()))
            window.contentView = host
            host.layoutSubtreeIfNeeded()
            var loaded: WKWebView?
            let deadline = ProcessInfo.processInfo.systemUptime + 8
            repeat {
                pump(0.05)
                if let v = find(host), !v.isLoading,
                   ShowBridgePolicy.localDocument(v.url, index: index) { loaded = v }
            } while loaded == nil && ProcessInfo.processInfo.systemUptime < deadline
            guard let view = loaded, !window.isVisible, !window.isKeyWindow,
                  !view.configuration.websiteDataStore.isPersistent,
                  let updater = view.navigationDelegate as? ShowUpdater else {
                print("FAIL load: view=\(find(host) != nil), urlOK=\(find(host)?.url == index), loading=\(String(describing: find(host)?.isLoading)), windowVisible=\(window.isVisible), persistent=\(String(describing: find(host)?.configuration.websiteDataStore.isPersistent)), updater=\(find(host)?.navigationDelegate is ShowUpdater)")
                exit(1)
            }
            var ready: Bool?
            view.evaluateJavaScript("document.title === 'GENIUS-SILENT-QA' && ['haptics','links','updater'].every(n => typeof window.webkit.messageHandlers[n]?.postMessage === 'function')") { value, _ in ready = value as? Bool }
            let readyDeadline = ProcessInfo.processInfo.systemUptime + 3
            while ready == nil && ProcessInfo.processInfo.systemUptime < readyDeadline { pump(0.02) }
            guard ready == true else { print("FAIL stage/bridges did not survive reopen"); exit(1) }
            refs.window = window; refs.view = view; refs.updater = updater
            // macOS has no public per-view WebContent PID. This guarded test-only
            // lookup prevents accidentally measuring another app's WebKit process.
            let sel = NSSelectorFromString("_webProcessIdentifier")
            let child = view.responds(to: sel) ? (view.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 : 0
            let before = Usage(getpid()), cb = Usage(child)
            let t = ProcessInfo.processInfo.systemUptime
            pump(5)
            let elapsed = ProcessInfo.processInfo.systemUptime - t
            report("cycle=\(cycle) shell", before, Usage(getpid()), elapsed)
            report("cycle=\(cycle) renderer", cb, Usage(child), elapsed)
            window.close()
        }
        return refs
    }
    @MainActor static func main() {
        setbuf(stdout, nil)
        let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
        guard Bundle.main.bundleIdentifier == "net.example.GeniusIdleQA",
              let index = ShowSource.indexURL,
              index.path.hasPrefix("/private/tmp/") || index.path.hasPrefix("/tmp/"),
              (try? String(contentsOf: index, encoding: .utf8).contains("GENIUS-SILENT-QA")) == true
        else { fatalError("Refusing non-fixture bundle") }
        verifyCounters()
        var matched = 0
        let t = ProcessInfo.processInfo.systemUptime
        for _ in 0..<20000 {
            if ShowSource.indexURL == index { matched += 1 }
        }
        precondition(matched == 20000)
        print(String(format: "bundled index 20000 checks elapsedMs=%.2f", (ProcessInfo.processInfo.systemUptime-t)*1000))
        var retained = 0
        for cycle in 1...3 {
            let refs = openAndClose(cycle, index: index)
            let before = Usage(getpid()), closed = ProcessInfo.processInfo.systemUptime
            pump(1)
            print("cycle=\(cycle) at1s retained window=\(refs.window != nil) view=\(refs.view != nil) updater=\(refs.updater != nil)")
            pump(4)
            report("cycle=\(cycle) closed-shell", before, Usage(getpid()), ProcessInfo.processInfo.systemUptime - closed)
            if !refs.allReleased { retained += 1 }
            print("cycle=\(cycle) at5s retained window=\(refs.window != nil) view=\(refs.view != nil) updater=\(refs.updater != nil)")
        }
        guard retained == 0 else { print("FAIL retained owners after close in \(retained) cycle(s)"); exit(1) }
    }
}
