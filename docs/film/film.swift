// Films film.html frame by frame, so every take is identical: film <folder for pictures> <first frame> <last frame> <frames a second> [another page]
// The app's own page plays inside it. app.js answers what the Mac side would, with sample lessons.
import AppKit
import WebKit

let a = CommandLine.arguments, here = URL(filePath: #filePath).deletingLastPathComponent(), out = URL(filePath: a[1]), first = Int(a[2])!, last = Int(a[3])!, fps = Double(a[4])!
let size = NSSize(width: 1920, height: 1080), config = WKWebViewConfiguration()
for key in ["allowFileAccessFromFileURLs", "javaScriptCanOpenWindowsAutomatically"] { config.preferences.setValue(true, forKey: key) }
config.setValue(true, forKey: "allowUniversalAccessFromFileURLs"); config.websiteDataStore = .nonPersistent()
config.userContentController.addUserScript(WKUserScript(source: try! String(contentsOf: here.appending(path: "app.js"), encoding: .utf8), injectionTime: .atDocumentStart, forMainFrameOnly: false))
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: config), window = NSWindow(contentRect: web.frame, styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = web
web.loadFileURL(here.appending(path: a.count > 5 ? a[5] : "film.html"), allowingReadAccessTo: here.deletingLastPathComponent().deletingLastPathComponent())
Task { @MainActor in
    do {
        while (try? await web.evaluateJavaScript("typeof seek")) as? String != "function" { try await Task.sleep(for: .milliseconds(100)) }
        _ = try await web.callAsyncJavaScript("await opened", contentWorld: .page)
        let shot = WKSnapshotConfiguration(); shot.snapshotWidth = NSNumber(value: 1920 / (window.screen ?? NSScreen.main)!.backingScaleFactor)
        for n in 0...last {   // a camera that starts later first goes through everything before, or its first pictures would be wrong
            _ = try await web.callAsyncJavaScript("await seek(t)", arguments: ["t": Double(n) / fps], contentWorld: .page)
            if n < first { continue }
            let picture = NSBitmapImageRep(data: try await web.takeSnapshot(configuration: shot).tiffRepresentation!)!
            try picture.representation(using: .jpeg, properties: [.compressionFactor: 0.96])!.write(to: out.appending(path: String(format: "%05d.jpg", n)))
        }
        exit(0)
    } catch { print("FAILED \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)"); exit(1) }
}
app.run()
