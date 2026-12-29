import AppKit
import PDFKit
import Vision
import WebKit

/// What the user added: its text, plus page pictures when it has any.
@MainActor
final class Source {
    let title: String
    let text: String
    private let pdf: PDFDocument?
    private let photo: Data?
    private var original: Data?
    private var chapters: [(title: String, text: String)] = []
    private static var opened: [String: Source] = [:]
    var pages: Int { pdf?.pageCount ?? (photo == nil ? 0 : 1) }

    private init(title: String, text: String, pdf: PDFDocument? = nil, photo: Data? = nil) {
        (self.title, self.text, self.pdf, self.photo) = (title, text, pdf, photo)
    }

    /// Keeps it in the library, so lessons can be reopened later.
    func save(link: String) throws -> [String: Any] {
        let id = UUID().uuidString.lowercased()
        var meta: [String: Any] = ["id": id, "title": title, "pages": pages, "words": text.split(whereSeparator: \.isWhitespace).count, "link": link]
        if chapters.count > 1 { meta["chapters"] = chapters.map { ["title": $0.title, "length": $0.text.utf16.count] as [String: Any] } }   // the text is the chapters, with a blank line between
        if let data = photo ?? original { try data.write(to: Store.file("docs", id, "bin")) }
        try Store.save("docs", id, String(decoding: JSONSerialization.data(withJSONObject: ["meta": meta, "text": text]), as: UTF8.self))
        Self.opened[id] = self; original = nil
        return meta.merging(["text": text]) { $1 }
    }

    static func saved(_ id: String) throws -> Source {
        if let source = opened[id] { return source }
        guard let data = try? Data(contentsOf: Store.file("docs", id, "bin")) else { throw Failure("The original file is missing.") }
        let pdf = data.starts(with: Data("%PDF".utf8)) ? PDFDocument(data: data) : nil
        let source = Source(title: "", text: "", pdf: pdf, photo: pdf == nil ? data : nil)
        opened[id] = source
        return source
    }

    /// Page picture as JPEG, small enough for both the screen and Claude.
    func page(_ i: Int) -> Data? {
        if let photo { return photo }
        guard let page = pdf?.page(at: i) else { return nil }
        return Self.jpeg(page.thumbnail(of: Self.fit(page.bounds(for: .cropBox).size, 1400), for: .cropBox))
    }

    static func pasted(_ text: String, title: String = "") -> Source {
        let first = !title.isEmpty ? title : text.split(whereSeparator: \.isNewline).first.map(String.init) ?? "Pasted text"
        return Source(title: first.count > 80 ? String(first.prefix(77)) + "…" : first, text: text)
    }

    static func file(_ name: String, _ data: Data, eyes: [String: Any] = [:]) async throws -> Source {
        let title = (name as NSString).deletingPathExtension
        let source: Source
        if data.starts(with: Data("PK".utf8)), let archive = try await Archive.open(data) {
            source = Source(title: archive.title.isEmpty ? title : archive.title, text: archive.chapters.map(\.text).joined(separator: "\n\n"))
            source.chapters = archive.chapters
        } else if data.starts(with: Data("%PDF".utf8)) {
            guard let pdf = PDFDocument(data: data), !pdf.isLocked else { throw Failure("This PDF is damaged or needs a password.") }
            var parts: [String] = []
            for i in 0..<pdf.pageCount {
                try Task.checkCancellation()
                guard let page = pdf.page(at: i) else { continue }
                var text = lines(page)
                if text.trimmingCharacters(in: .whitespacesAndNewlines).count < 20 {   // scanned page
                    let picture = page.thumbnail(of: fit(page.bounds(for: .cropBox).size, 2400), for: .cropBox)
                    if let jpeg = jpeg(picture) { text = try await read(jpeg, eyes) }
                }
                parts.append(text)
            }
            source = Source(title: title, text: parts.joined(separator: "\n\n"), pdf: pdf)
            source.original = data
        } else if let image = NSImage(data: data), let size = image.representations.first.map({ CGSize(width: $0.pixelsWide, height: $0.pixelsHigh) }), size.width > 0 {
            guard let big = jpeg(image, fit(size, 3000)), let small = jpeg(image, fit(size, 1600)) else { throw Failure("I couldn't open this picture.") }
            source = Source(title: title, text: try await read(big, eyes), photo: small)
        } else if let text = String(data: data, encoding: .utf8), !text.hasPrefix("{\\rtf") {
            source = Source(title: title, text: text)
        } else if let doc = try? NSAttributedString(data: data, options: [:], documentAttributes: nil) {   // Word, RTF
            source = Source(title: title, text: doc.string)
        } else {
            throw Failure("I can't open this kind of file. Try a PDF, a photo, or a Word, PowerPoint, EPUB or text file.")
        }
        // A photo of only a drawing has no words, but Claude can still teach it.
        if source.photo == nil, source.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { throw Failure("I couldn't find any text in this file.") }
        return source
    }

    static func link(_ address: String, reader: [String: Any] = [:]) async throws -> Source {
        guard let url = URL(string: address), ["http", "https"].contains(url.scheme?.lowercased()) else { throw Failure("That doesn't look like a web link.") }
        func site(_ names: String...) -> Bool { let host = url.host()?.lowercased() ?? ""; return names.contains { host == $0 || host.hasSuffix("." + $0) } }
        if site("youtube.com", "youtu.be") { return try await ArticleLoader().video(url) }
        if site("vimeo.com") { throw Failure("I can only read YouTube videos. Open this one's transcript, copy it and paste it here.") }   // the page itself holds only the description
        var request = URLRequest(url: url, timeoutInterval: 25)
        request.setValue("application/pdf,text/html;q=0.9,*/*;q=0.8", forHTTPHeaderField: "Accept")
        if let (data, response) = try? await URLSession.shared.data(for: request), data.starts(with: Data("%PDF".utf8)) {
            return try await file(response.suggestedFilename ?? url.lastPathComponent, data)
        }
        return try await ArticleLoader().load(url, reader)
    }

    fileprivate static func article(_ title: String, _ text: String) -> Source { Source(title: title, text: text) }

    /// PDFKit cuts a line wherever letter spacing changes, even inside a word. Rejoin pieces that sit on the same line.
    private static func lines(_ page: PDFPage) -> String {
        var text = "", last = CGRect.null
        for piece in page.selection(for: page.bounds(for: .cropBox))?.selectionsByLine() ?? [] {
            let s = (piece.string ?? "").replacingOccurrences(of: "\u{FFFC}", with: "").replacingOccurrences(of: "\n", with: ""), box = piece.bounds(for: page)
            if s.isEmpty || (!last.isNull && last.insetBy(dx: -1, dy: -1).contains(box)) { continue }   // empty, or the same letters again
            let gap = box.minX - last.maxX, height = min(box.height, last.height)
            if !last.isNull, abs(box.midY - last.midY) < height / 2, gap > -height / 2, gap < height * 2 {
                text += gap > height * 0.12 && !text.hasSuffix(" ") ? " " + s : s
            } else { text += (text.isEmpty ? "" : "\n") + s }
            last = box
        }
        return text
    }

    /// The words in a picture, found by Apple's text recognition or by the model chosen in Settings.
    private static func read(_ jpeg: Data, _ eyes: [String: Any]) async throws -> String {
        if eyes["id"] as? String == "local" { return try await Local.read(jpeg, eyes["address"] as? String ?? "", eyes["model"] as? String ?? "") }
        return try await RecognizeDocumentsRequest().perform(on: jpeg).map(\.document.text.transcript).joined(separator: "\n\n")
    }
    private static func fit(_ s: CGSize, _ longest: CGFloat) -> CGSize {
        let k = min(longest / max(s.width, s.height, 1), s.width > 1500 ? 1 : 4)
        return CGSize(width: s.width * k, height: s.height * k)
    }
    private static func jpeg(_ image: NSImage, _ size: CGSize? = nil) -> Data? {
        let size = size ?? image.size
        guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return nil }
        NSGraphicsContext.saveGraphicsState(); defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSColor.white.setFill(); NSRect(origin: .zero, size: size).fill()
        image.draw(in: NSRect(origin: .zero, size: size))
        return rep.representation(using: .jpeg, properties: [.compressionFactor: 0.8])
    }
}

/// Loads a page in a hidden browser, so sites built with scripts work, and keeps only the article.
@MainActor
private final class ArticleLoader: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    private var done: CheckedContinuation<Void, Error>?
    private var status = 200
    private var frames: [WKFrameInfo] = []
    private let web: WKWebView

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = .all
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 1600), configuration: config)
        super.init()
        config.userContentController.add(self, contentWorld: .defaultClient, name: "frame")
        config.userContentController.addUserScript(WKUserScript(source: "if (window !== top) webkit.messageHandlers.frame.postMessage(1)", injectionTime: .atDocumentEnd, forMainFrameOnly: false, in: .defaultClient))
    }

    func load(_ url: URL, _ reader: [String: Any]) async throws -> Source {
        web.navigationDelegate = self
        let timeout = Task { try await Task.sleep(for: .seconds(25)); self.finish(nil) }   // read whatever has loaded by then
        defer { timeout.cancel(); web.stopLoading(); web.configuration.userContentController.removeAllScriptMessageHandlers() }
        try await withCheckedThrowingContinuation { done = $0; web.load(URLRequest(url: url)) }
        guard status < 400 else { throw Failure(status == 404 || status == 410 ? "That page doesn't exist any more (error \(status))." : "This site refused to open the page (error \(status)). Copy the text and paste it here instead.") }
        try await Task.sleep(for: .seconds(1))   // let script-built pages fill in
        let id = reader["id"] as? String ?? "defuddle", mozilla = id == "readability"
        let library = try String(contentsOf: webFile(mozilla ? "readability.js" : "defuddle.js"), encoding: .utf8)
        let clean = library + """
            ;document.querySelectorAll('.references, .reflist, .navbox, .mw-editsection, sup.reference').forEach(e => e.remove());   // nobody wants a bibliography read aloud
            // Formulas are pictures or hidden markup, so they would vanish from the sentence. Put them back as words.
            document.querySelectorAll('.mwe-math-element, math').forEach(m => {
              if (!m.isConnected) return;
              let wiki; try { wiki = JSON.parse(m.dataset?.mw || m.getAttribute('data-mw')).body.extsrc } catch {}
              const tex = wiki || m.getAttribute('alttext') || m.querySelector('[alttext]')?.getAttribute('alttext') || m.querySelector('img')?.alt || m.querySelector('annotation')?.textContent || m.textContent;
              m.parentElement?.matches('.katex-mathml') && m.closest('.katex')?.querySelector('.katex-html')?.remove();   // the same formula again, for the eye
              if (tex) (m.closest('mjx-container') || m).replaceWith(' ' + tex.replace(/\\\\(?:begin|end)\\{\\w+\\*?\\}|\\\\(displaystyle|boldsymbol|mathbf|mathrm|mathit|textbf|text|left|right|frac|[,;!])/g, '').replace(/\\\\\\\\/g, ' ').replace(/\\}\\s*\\{/g, ' over ').replace(/\\\\(\\w+)/g, ' $1 ').replace(/[{}&]/g, '').replace(/\\s+/g, ' ').trim() + ' ');
            });
            const extras = 'figure,table,sup,script,style,button,form,nav,aside,#footnotes';
            if (\(id == "page")) { document.querySelectorAll(extras.replace('table,', '')).forEach(e => e.remove()); return { title: document.title, text: document.body.innerText.trim() } }
            const a = \(mozilla ? "new Readability(document.cloneNode(true)).parse() || { content: '' }" : "new Defuddle(document, { url: location.href }).parse()"), title = a.title || document.title;
            const d = document.createElement('div'); d.innerHTML = a.content;
            d.querySelectorAll(extras).forEach(e => e.remove());
            document.body.replaceChildren(d);
            return { title, text: d.innerText.trim() };
            """
        var page = try await web.callAsyncJavaScript(clean, contentWorld: .defaultClient) as? [String: Any]
        if Self.words(page) < 60 {   // some sites, like Claude's shared pages, put everything in an inner frame
            try await Task.sleep(for: .seconds(4))
            for frame in frames {
                let inner = try? await web.callAsyncJavaScript("return { title: document.title, text: document.body.innerText.trim() }", in: frame, contentWorld: .defaultClient) as? [String: Any]
                if Self.words(inner) > max(60, Self.words(page)) { page = inner }
            }
        }
        guard let page, let text = page["text"] as? String, Self.words(page) >= 60 else {
            throw Failure("I opened this link but found no article on it. It may need a sign-in, or be a video or an app. Copy the text and paste it here instead.")
        }
        return .article(page["title"] as? String ?? url.host() ?? "Article", id == "local" ? try await Cleaner.clean(text, reader) : text)
    }

    /// A video's own transcript, read from the panel YouTube shows when someone presses "Show transcript".
    func video(_ url: URL) async throws -> Source {
        web.navigationDelegate = self
        web.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"   // the plain web view gets an old page without transcripts
        let timeout = Task { try await Task.sleep(for: .seconds(25)); self.finish(nil) }
        defer { timeout.cancel(); web.stopLoading(); web.configuration.userContentController.removeAllScriptMessageHandlers() }
        try await withCheckedThrowingContinuation { done = $0; web.load(URLRequest(url: url)) }
        let script = """
            const wait = ms => new Promise(r => setTimeout(r, ms)), has = !!window.ytInitialPlayerResponse?.captions; let parts = [];
            for (let i = 0; i < 30 && !parts.length; i++) {
              document.querySelector('#description #expand, tp-yt-paper-button#expand')?.click();
              if (i % 6 === 1) [...document.querySelectorAll('button')].find(b => /transcript/i.test(b.getAttribute('aria-label') || b.textContent))?.click();
              await wait(500);
              parts = [...document.querySelectorAll('ytd-transcript-segment-renderer .segment-text')]; if (!parts.length) parts = [...document.querySelectorAll('transcript-segment-view-model span')];
            }
            return { title: document.title.replace(/ - YouTube$/, ''), has, text: parts.map(p => p.textContent.trim()).filter(t => t && !/^[\\d:]+$/.test(t)).join(' ').replace(/\\[[^\\]]{1,30}\\]/g, '').replace(/\\s+/g, ' ') };
            """
        var page: [String: Any]?
        for _ in 0..<3 where page == nil {   // YouTube sometimes reloads itself, which stops the script
            page = try? await web.callAsyncJavaScript(script, contentWorld: .page) as? [String: Any]
            if page == nil { try await Task.sleep(for: .seconds(2)) }
        }
        guard let page, let text = page["text"] as? String, Self.words(page) > 20 else {
            throw Failure(page?["has"] as? Bool == true ? "YouTube didn't show this video's transcript. Try again, or copy the transcript and paste it here." : "This video has no transcript, so there is nothing I can read.")
        }
        return .article(page["title"] as? String ?? "Video", text)
    }

    private static func words(_ page: [String: Any]?) -> Int { (page?["text"] as? String ?? "").split(whereSeparator: \.isWhitespace).count }

    private func finish(_ error: Error?) {
        if let error { done?.resume(throwing: error) } else { done?.resume() }
        done = nil
    }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) { frames.append(message.frameInfo) }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if r.isForMainFrame { status = (r.response as? HTTPURLResponse)?.statusCode ?? 200 }
        return .allow
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { finish(nil) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { finish(e) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { finish(e) }
}

/// Optional reader: Defuddle finds the article, then a model on this Mac points out leftover lines such as "Read more". It can only remove lines, never rewrite them.
enum Cleaner {
    static func clean(_ text: String, _ reader: [String: Any]) async throws -> String {
        var chunks: [[String]] = [[]], size = 0
        for line in text.split(whereSeparator: \.isNewline).map({ $0.trimmingCharacters(in: .whitespaces) }) where !line.isEmpty {
            if size + line.count > 6000, !chunks[chunks.count - 1].isEmpty { chunks.append([]); size = 0 }
            chunks[chunks.count - 1].append(line); size += line.count
        }
        var kept: [String] = []
        for lines in chunks {
            let answer = try await Local.chat(reader["address"] as? String ?? "", reader["model"] as? String ?? "", """
                These are numbered lines from a web page. Most belong to the article. List the numbers of lines that do not: share or sign-up buttons, adverts, cookie notices, photo credits, menus, and links to other articles. Never list a heading, list item or sentence of the article itself.
                Answer only with JSON like {"remove":[3,9]}, or {"remove":[]} when every line belongs.

                """ + lines.enumerated().map { "\($0 + 1): \($1)" }.joined(separator: "\n"))
            kept += keep(lines, without: (try? JSONSerialization.jsonObject(with: Data(answer.utf8)) as? [String: Any])?["remove"] as? [Int] ?? [])
        }
        return kept.joined(separator: "\n\n")
    }

    /// Leftovers are short and few. Small models often point at real text too, so if one points at more than a tenth, ignore it: losing text is worse than hearing a stray line.
    static func keep(_ lines: [String], without numbers: [Int]) -> [String] {
        let drop = Set(numbers.map { $0 - 1 }.filter { lines.indices.contains($0) && lines[$0].count < 120 })
        let lost = drop.reduce(0) { $0 + lines[$1].count }
        return lost * 10 > lines.reduce(0) { $0 + $1.count } ? lines : lines.indices.filter { !drop.contains($0) }.map { lines[$0] }
    }
}
