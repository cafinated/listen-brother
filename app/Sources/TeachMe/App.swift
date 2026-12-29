import AppKit
import SwiftUI
import UniformTypeIdentifiers
import WebKit

func webFile(_ name: String) -> URL { Bundle.main.resourceURL!.appending(path: "web/" + name) }

@main
struct TeachMeApp: App {
    @ObservedObject private var bridge = Bridge.shared
    init() { if CommandLine.arguments.contains("--check") { Task { await check() } } else { DispatchQueue.main.async { if Place.settle() { Anywhere.shared.start() } } } }
    var body: some Scene {
        Window("Listen Brother", id: "main") {
            WebView().ignoresSafeArea().frame(minWidth: bridge.mini ? 380 : 820, minHeight: bridge.mini ? 150 : 600)
                .onOpenURL { Anywhere.shared.open($0) }
        }
        .windowStyle(.hiddenTitleBar)   // the page runs to the top edge and leaves 28 points for the window buttons
        .defaultSize(width: 1200, height: 820)
    }
}

struct WebView: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { Bridge.shared.web }
    func updateNSView(_ view: WKWebView, context: Context) {}
}

/// Answers the requests that web/index.html makes with call(op, …).
@MainActor
final class Bridge: NSObject, ObservableObject, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate {
    static let shared = Bridge()   // one voice engine, however often SwiftUI rebuilds its views
    let web: WKWebView
    private let ai = AI()
    private let voices = Voices()
    private let ear = Ear()
    private var recording: Task<Void, Error>?
    private var opening: Task<Source, Error>?
    @Published var mini = false
    private var fullFrame: NSRect?

    override init() {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        if CommandLine.arguments.contains("--check") { config.websiteDataStore = .nonPersistent() }   // tests start fresh and never touch the user's settings
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
        (web.uiDelegate, web.navigationDelegate) = (self, self)
        web.loadFileURL(webFile("index.html"), allowingReadAccessTo: webFile(""))
    }

    /// Runs something in the page.
    func page(_ script: String, _ values: [String: Any] = [:]) { web.callAsyncJavaScript(script, arguments: values, in: nil, in: .page) { _ in } }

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
            if let data = Data(base64Encoded: string("data")), !data.isEmpty {
                let name = string("name"), eyes = options("eyes"), work = Task { try await Source.file(name, data, eyes: eyes) }
                opening = work; s = try await work.value
            }
            else if !string("url").isEmpty { s = try await .link(string("url"), reader: options("reader")) }
            else { s = .pasted(string("text"), title: string("title")) }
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
            let session = string("session")
            return try await ai.ask(options("ai"), string("prompt"), pictures: pictures, session: session, resume: m["resume"] as? Bool ?? false,
                                    name: string("name"), folder: Store.chatFolder(string("project"))) { self.page("streamed(id, text)", ["id": session, "text": $0 ?? NSNull()]) }
        case "list":
            return Store.list(string("kind"))
        case "load":
            return try Store.load(string("kind"), string("id"))
        case "save":
            try Store.save(string("kind"), string("id"), string("json")); return true
        case "delete":
            try Store.delete(string("kind"), string("id")); return true
        case "cancel":
            if string("session").isEmpty { opening?.cancel() }   // a model can need minutes for a long scan
            ai.cancel(string("session")); return true
        case "voices":
            return Voices.list()
        case "inbox":
            return Anywhere.shared.take()
        case "grab":
            return try await Anywhere.shared.grab()?.base64EncodedString() ?? ""
        case "listen":
            try await ear.start(string("language")) { self.page("heard(text)", ["text": $0]) }; return true
        case "stopListening":
            ear.stop(); return true
        case "theme":
            NSApp.appearance = NSAppearance(named: m["dark"] as? Bool == true ? .darkAqua : .aqua); return true
        case "mini":
            return setMini(m["on"] as? Bool ?? false)
        case "saveAudio":
            return try await saveAudio(string("name"), m["parts"] as? [[String: Any]] ?? [], m["gap"] as? Double ?? 0.3)
        case "stopAudio":
            recording?.cancel(); return true
        case "update":
            var r = URLRequest(url: URL(string: "https://api.github.com/repos/cafinated/listen-brother/releases/latest")!, timeoutInterval: 15); r.setValue("app", forHTTPHeaderField: "User-Agent")
            let release = try JSONSerialization.jsonObject(with: await URLSession.shared.data(for: r).0) as? [String: Any]
            return ["here": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "", "latest": (release?["tag_name"] as? String ?? "").trimmingPrefix("v").description]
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
        case "website":   // only the download pages that the app offers
            guard let page = ["claude": "https://claude.com/claude-code", "chatgpt": "https://chatgpt.com/download", "ollama": "https://ollama.com/download", "update": "https://github.com/cafinated/listen-brother/releases/latest"][string("id")] else { throw Failure("Unknown page.") }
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
        guard let window = web.window, let url = await place(name, .pdf, "pdf") else { return false }
        writePDF(url, window)
        return true
    }

    /// Asks where to save a file.
    private func place(_ name: String, _ type: UTType, _ ending: String) async -> URL? {
        guard let window = web.window else { return nil }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [type]
        panel.nameFieldStringValue = name.replacing("/", with: "-").replacing(":", with: "-") + "." + ending
        return await panel.beginSheetModal(for: window) == .OK ? panel.url : nil
    }

    /// Speaks every part, { text, voice }, into one audio file.
    private func saveAudio(_ name: String, _ parts: [[String: Any]], _ gap: Double) async throws -> Bool {
        guard let url = await place(name, .mpeg4Audio, "m4a") else { return false }
        return try await writeAudio(parts, to: url, gap)
    }
    func writeAudio(_ parts: [[String: Any]], to url: URL, _ gap: Double) async throws -> Bool {
        recording?.cancel()
        let awake = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "Saving audio")
        defer { ProcessInfo.processInfo.endActivity(awake) }
        let task = Task { try await Recorder.write(parts.count, to: url, gap: gap, { try await self.voices.say(parts[$0]["text"] as? String ?? "", parts[$0]["voice"] as? [String: Any] ?? [:]) }) { self.page("window.recording?.(part)", ["part": $0]) } }
        recording = task
        do { try await task.value; return true } catch is CancellationError { return false }
    }

    /// A small window that stays above other apps, and back.
    private func setMini(_ on: Bool) -> Bool {
        guard let window = web.window, on != mini else { return mini }
        if on { fullFrame = window.frame }
        mini = on
        DispatchQueue.main.async {   // after SwiftUI has changed the smallest size it allows
            window.level = on ? .floating : .normal
            window.collectionBehavior = on ? [.canJoinAllSpaces, .fullScreenAuxiliary] : [.fullScreenPrimary]
            let screen = window.screen?.visibleFrame ?? .zero
            window.setFrame(on ? NSRect(x: screen.maxX - 480, y: screen.maxY - 230, width: 460, height: 210) : self.fullFrame ?? NSRect(x: screen.midX - 600, y: screen.midY - 410, width: 1200, height: 820), display: true, animate: true)
        }
        return on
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
/// `js:<file>` runs a test script in the page. `call:{"op":…}` sends one request straight to the app; `settings:` opens Settings. `place:` tests the rule of one copy.
/// `teach:`, `summarize:` or `reading:` in front runs it through the real screens; `show:<lesson id>` reopens a saved one. Uses a throwaway library.
@MainActor
private func check() async {
    setvbuf(stdout, nil, _IOLBF, 0)
    for (n, arg) in CommandLine.arguments.dropFirst(2).enumerated() {
        if arg.hasPrefix("call:"), let m = try? JSONSerialization.jsonObject(with: Data(arg.dropFirst(5).utf8)) as? [String: Any] {
            let start = Date()
            if m["op"] as? String == "writeAudio" {   // saving audio without the save panel
                let url = URL.temporaryDirectory.appending(path: "teachme-check.m4a")
                do { print("\n=== audio \(try await Bridge.shared.writeAudio(m["parts"] as? [[String: Any]] ?? [], to: url, 0.3)) \(url.path)") } catch { print("\n=== audio FAILED: \(error.localizedDescription)") }
                continue
            }
            do { print("\n=== \(arg.prefix(200))\n\(String(describing: try await Bridge.shared.answer(m["op"] as? String ?? "", m)).prefix(m["show"] as? Int ?? 1500))") } catch { print("\n=== \(arg.prefix(200))\nFAILED: \(error.localizedDescription)") }
            print("took \(Date().timeIntervalSince(start))s"); continue
        }
        if arg == "place:" { print("\n=== \(arg)\n\((try? Place.test()) ?? "place FAILED")"); continue }
        let parts = arg.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        if parts.first == "listenbrother" {   // what a link from the browser would put in the box
            Anywhere.shared.open(URL(string: arg)!); try? await Task.sleep(for: .seconds(1))
            print("\n=== \(arg)\n\((try? await Bridge.shared.web.evaluateJavaScript("$('input').value")) ?? "")"); continue
        }
        if parts.count == 2, parts[0] == "js" {   // runs a test script in the page, such as app/flow.test.js, and takes a picture
            let web = Bridge.shared.web
            while (try? await web.evaluateJavaScript("typeof selfShow")) as? String != "function" { try? await Task.sleep(for: .milliseconds(200)) }
            do { print("\n=== \(arg)\n\(try await web.callAsyncJavaScript(String(contentsOf: URL(fileURLWithPath: parts[1]), encoding: .utf8), contentWorld: .page) ?? "")") } catch { print("\n=== \(arg)\nFAILED: \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)") }
            try? await Task.sleep(for: .milliseconds(700))
            try? await web.takeSnapshot(configuration: nil).tiffRepresentation?.write(to: URL.temporaryDirectory.appending(path: "teachme-js-\((parts[1] as NSString).lastPathComponent).tiff"))
            continue
        }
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
        } catch { print("\n=== \(arg)\nFAILED: \(error.localizedDescription) \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? "")") }
    }
    do {
        let voices = Voices(); _ = try await voices.say("", [:])
        let start = Date(), wav = try await voices.say("This is Bella, checking that the voice works.", [:])
        print("\nvoice: \(wav.count) bytes in \(Date().timeIntervalSince(start)) seconds")
    } catch { print("voice FAILED: \(error.localizedDescription)") }
    exit(0)
}
