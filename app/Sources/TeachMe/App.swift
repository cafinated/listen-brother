import AppKit
import SwiftUI
import WebKit

func webFile(_ name: String) -> URL { Bundle.main.resourceURL!.appending(path: "web/" + name) }

@main
struct TeachMeApp: App {
    init() { if CommandLine.arguments.contains("--check") { Task { await check() } } }
    var body: some Scene {
        Window("Listen Brother", id: "main") { WebView().ignoresSafeArea(edges: .bottom).frame(minWidth: 820, minHeight: 600) }
            .defaultSize(width: 1200, height: 820)
    }
}

struct WebView: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { Bridge.shared.web }
    func updateNSView(_ view: WKWebView, context: Context) {}
}

/// Answers the requests that web/index.html makes with call(op, …).
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate {
    static let shared = Bridge()   // one voice engine, however often SwiftUI rebuilds its views
    let web: WKWebView
    private let ai = AI()
    private let voices = Voices()

    override init() {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
        (web.uiDelegate, web.navigationDelegate) = (self, self)
        web.loadFileURL(webFile("index.html"), allowingReadAccessTo: webFile(""))
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let m = message.body as? [String: Any], let op = m["op"] as? String else { return (nil, "Bad request") }
        do { return (try await answer(op, m), nil) } catch { return (nil, error.localizedDescription) }
    }

    func answer(_ op: String, _ m: [String: Any]) async throws -> Any {
        func string(_ key: String) -> String { m[key] as? String ?? "" }
        func options(_ key: String) -> [String: Any] { m[key] as? [String: Any] ?? [:] }
        switch op {
        case "prompts":
            return try ["teach", "summarize", "ask"].map { try String(contentsOf: webFile("\($0).md"), encoding: .utf8) }
        case "open":
            let s: Source
            if let data = Data(base64Encoded: string("data")), !data.isEmpty { s = try await .file(string("name"), data) }
            else if !string("url").isEmpty { s = try await .link(string("url"), reader: options("reader")) }
            else { s = .pasted(string("text")) }
            return try s.save(link: string("url"))
        case "page":
            return try Source.saved(string("doc")).page(m["i"] as? Int ?? 0)?.base64EncodedString() ?? ""
        case "say":
            return try await voices.say(string("text"), options("voice")).base64EncodedString()
        case "ask":
            let pictures = (m["pages"] as? [[String: Any]] ?? []).compactMap { p -> (label: String, jpeg: Data)? in
                guard let id = p["doc"] as? String, let i = p["i"] as? Int, let jpeg = try? Source.saved(id).page(i) else { return nil }
                return (p["label"] as? String ?? "", jpeg)
            }
            return try await ai.ask(options("ai"), string("prompt"), pictures: pictures, session: string("session"), resume: m["resume"] as? Bool ?? false,
                                    name: string("name"), folder: Store.chatFolder(string("project")))
        case "list":
            return Store.list(string("kind"))
        case "load":
            return try Store.load(string("kind"), string("id"))
        case "save":
            try Store.save(string("kind"), string("id"), string("json")); return true
        case "delete":
            try Store.delete(string("kind"), string("id")); return true
        case "cancel":
            ai.cancel(); return true
        case "settings":
            async let claude = AI.claudeStatus(), chatGPT = AI.chatGPTStatus()
            var servers: [String: Any] = [:]
            for address in Set([Local.ollama] + (m["addresses"] as? [String] ?? [])) { servers[address] = await Local.models(address) }
            return ["claude": await claude, "chatgpt": await chatGPT, "voices": Voices.list(), "servers": servers]
        case "connect":
            return try await ai.connect(string("id"))
        case "install":
            let key = string("key"), show = { [web] (part: Double) in web.callAsyncJavaScript("installing(key, part)", arguments: ["key": key, "part": min(part, 1)], in: nil, in: .page) { _ in } }
            if string("engine").isEmpty { try await Local.install(string("address"), string("model"), show) } else { try await voices.install(string("engine"), show) }
            return true
        case "website":   // only the download pages that Settings offers
            guard let page = ["claude": "https://claude.com/claude-code", "chatgpt": "https://chatgpt.com/download", "ollama": "https://ollama.com/download"][string("id")] else { throw Failure("Unknown page.") }
            return NSWorkspace.shared.open(URL(string: page)!)
        case "copy":
            NSPasteboard.general.clearContents(); return NSPasteboard.general.setString(string("text"), forType: .string)
        case "savePDF":
            return try await savePDF(string("name"))
        default:
            throw Failure("Unknown request \(op)")
        }
    }

    private func savePDF(_ name: String) async throws -> Bool {
        guard let window = web.window else { return false }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.pdf]
        panel.nameFieldStringValue = name.replacing("/", with: "-").replacing(":", with: "-") + ".pdf"
        guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { return false }
        writePDF(url, window)
        return true
    }

    func writePDF(_ url: URL, _ window: NSWindow) {
        let info = NSPrintInfo()
        info.jobDisposition = .save
        info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = url
        (info.topMargin, info.bottomMargin, info.leftMargin, info.rightMargin) = (36, 36, 36, 36)
        info.horizontalPagination = .fit
        let op = web.printOperation(with: info)
        (op.showsPrintPanel, op.showsProgressPanel) = (false, false)
        op.view?.frame = NSRect(origin: .zero, size: info.paperSize)   // WebKit prints blank pages without a frame
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo) async -> [URL]? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        return await panel.begin() == .OK ? panel.urls : nil
    }
    // The window only ever shows the app's own page.
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        action.request.url?.isFileURL == true || action.request.url?.scheme == "about" ? .allow : .cancel
    }
}

/// `TeachMe --check <link or file>…` prints what the app reads from each one, and times the voice.
/// `call:{"op":…}` sends one request straight to the app; `settings:` opens Settings.
/// `teach:`, `summarize:` or `reading:` in front runs it through the real screens; `show:<lesson id>` reopens a saved one. Uses a throwaway library.
@MainActor
private func check() async {
    setvbuf(stdout, nil, _IOLBF, 0)
    for (n, arg) in CommandLine.arguments.dropFirst(2).enumerated() {
        if arg.hasPrefix("call:"), let m = try? JSONSerialization.jsonObject(with: Data(arg.dropFirst(5).utf8)) as? [String: Any] {
            let start = Date()
            do { print("\n=== \(arg.prefix(200))\n\(String(describing: try await Bridge.shared.answer(m["op"] as? String ?? "", m)).prefix(m["show"] as? Int ?? 1500))") } catch { print("\n=== \(arg.prefix(200))\nFAILED: \(error.localizedDescription)") }
            print("took \(Date().timeIntervalSince(start))s"); continue
        }
        let parts = arg.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        if parts.count == 2, ["teach", "summarize", "reading", "show", "project", "settings"].contains(parts[0]) {
            while (try? await Bridge.shared.web.evaluateJavaScript("typeof selfShow")) as? String != "function" { try? await Task.sleep(for: .milliseconds(200)) }
            let web = Bridge.shared.web; if let js = ProcessInfo.processInfo.environment["CHECK_JS"] { _ = try? await web.evaluateJavaScript(js) }   // for this run only
            let start = Date(), file = try? Data(contentsOf: URL(fileURLWithPath: parts[1]))
            let result = try? await web.callAsyncJavaScript("return await selfCheck(mode, input, data)",
                arguments: ["mode": parts[0], "input": parts[1], "data": file?.base64EncodedString() ?? ""], contentWorld: .page)
            print("pid \(getpid()) \(arg) after \(Int(Date().timeIntervalSince(start)))s: \(result ?? "FAILED")")
            for scene in 0..<40 {   // one picture of every scene, then the quiz, notes and start screen
                guard (try? await web.callAsyncJavaScript("return await selfShow(n)", arguments: ["n": scene], contentWorld: .page)) as? Bool == true else { break }
                try? await Task.sleep(for: .milliseconds(700))
                try? await web.takeSnapshot(configuration: nil).tiffRepresentation?.write(to: URL.temporaryDirectory.appending(path: "teachme-\(getpid())-\(n)-\(scene).tiff"))
            }
            if let window = web.window { Bridge.shared.writePDF(URL.temporaryDirectory.appending(path: "teachme-\(getpid())-\(n)-notes.pdf"), window); try? await Task.sleep(for: .seconds(3)) }
            continue
        }
        do {
            let s = arg.hasPrefix("http") ? try await Source.link(arg) : try await Source.file((arg as NSString).lastPathComponent, Data(contentsOf: URL(fileURLWithPath: arg)))
            print("\n=== \(arg)\ntitle: \(s.title)\npages: \(s.pages), page 1 picture: \(s.page(0)?.count ?? 0) bytes, characters: \(s.text.count)\n\(s.text.prefix(4000))\n…\n\(s.text.suffix(300))")
        } catch { print("\n=== \(arg)\nFAILED: \(error.localizedDescription)") }
    }
    do {
        let voices = Voices(); _ = try await voices.say("", [:])
        let start = Date(), wav = try await voices.say("This is Bella, checking that the voice works.", [:])
        print("\nvoice: \(wav.count) bytes in \(Date().timeIntervalSince(start)) seconds")
    } catch { print("voice FAILED: \(error.localizedDescription)") }
    exit(0)
}
