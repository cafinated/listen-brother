import Foundation

/// Books (EPUB) and slides (PowerPoint): zip files with web-like pages inside. Read one entry at a time, never unpacked to disk.
enum Archive {
    static func open(_ data: Data) async throws -> (title: String, chapters: [(title: String, text: String)])? {
        let file = URL.temporaryDirectory.appending(path: UUID().uuidString + ".zip")
        try data.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        return try await Task.detached {
            let names = Set(String(decoding: unzip(["-Z1", file.path]), as: UTF8.self).split(separator: "\n").map(String.init))
            if names.contains("META-INF/container.xml") { return try book(file) }
            if names.contains("ppt/presentation.xml") { return try slides(file, names) }
            return nil   // Word files are zips too, and macOS opens those itself
        }.value
    }

    private static func unzip(_ args: [String]) -> Data {
        let p = Process(), pipe = Pipe()
        (p.executableURL, p.arguments, p.standardOutput, p.standardError) = (URL(fileURLWithPath: "/usr/bin/unzip"), args, pipe, FileHandle.nullDevice)
        guard (try? p.run()) != nil else { return Data() }
        var out = Data()
        while case let part = pipe.fileHandleForReading.availableData, !part.isEmpty { out += part; if out.count > 50_000_000 { p.terminate(); return Data() } }   // no honest chapter is this big
        p.waitUntilExit()
        return out
    }
    private static func xml(_ file: URL, _ name: String, html: Bool = false) -> XMLDocument? {
        let literal = name.replacing(#/[\[\]*?\\]/#) { "\\" + $0.output }   // unzip treats these as wildcards
        let data = unzip(["-p", file.path, literal])
        // The tidy step guesses the wrong letters from raw bytes and fails on an XML line, so give it plain text.
        if html, let text = String(data: data, encoding: .utf8) { return try? XMLDocument(xmlString: text.replacing(#/^\s*<\?xml.*?\?>/#, with: ""), options: [.nodeLoadExternalEntitiesNever, .documentTidyHTML]) }
        return data.isEmpty ? nil : try? XMLDocument(data: data, options: [.nodeLoadExternalEntitiesNever, html ? .documentTidyHTML : []])
    }
    /// Everything with that name inside the node. XPath also returns what comes after it, so walk the tree.
    private static func find(_ node: XMLNode?, _ name: String) -> [XMLElement] {
        (node?.children ?? []).flatMap { child in ((child as? XMLElement).map { $0.localName == name ? [$0] : [] } ?? []) + find(child, name) }
    }
    private static func value(_ e: XMLElement, _ name: String) -> String { e.attribute(forName: name)?.stringValue ?? "" }
    /// "text/ch1.xhtml" next to "OEBPS/content.opf" is "OEBPS/text/ch1.xhtml".
    private static func path(_ link: String, from file: String) -> String {
        let link = String(link.split(separator: "#").first ?? "")
        if link.hasPrefix("/") { return String(link.dropFirst()) }
        var parts = file.split(separator: "/").dropLast().map(String.init)
        for part in (link.removingPercentEncoding ?? link).split(separator: "/") { if part == ".." { _ = parts.popLast() } else if part != "." { parts.append(String(part)) } }
        return parts.joined(separator: "/")
    }

    private static func book(_ file: URL) throws -> (String, [(title: String, text: String)]) {
        guard let root = find(xml(file, "META-INF/container.xml"), "rootfile").first.map({ value($0, "full-path") }), let opf = xml(file, root) else { throw Failure("This book is damaged.") }
        if !unzip(["-p", file.path, "META-INF/rights.xml"]).isEmpty { throw Failure("This book is copy-protected, so I can't read it.") }
        let items = Dictionary(find(opf, "item").map { (value($0, "id"), value($0, "href")) }) { $1 }
        var chapters: [(title: String, text: String)] = []
        for ref in find(opf, "itemref") where value(ref, "linear") != "no" {
            guard let href = items[value(ref, "idref")], let page = xml(file, path(href, from: root), html: true), let body = find(page, "body").first else { continue }
            let text = words(body).replacing(#/\n\s*\n\s*/#, with: "\n\n").trimmingCharacters(in: .whitespacesAndNewlines)
            if text.isEmpty { continue }
            let heading = ["h1", "h2", "h3"].lazy.compactMap { find(body, $0).first }.first.map { words($0).split(whereSeparator: \.isWhitespace).joined(separator: " ") } ?? ""
            // A page without a heading usually carries on the chapter before it.
            if heading.isEmpty, let last = chapters.indices.last, chapters[last].text.count > 200 { chapters[last].text += "\n\n" + text } else { chapters.append((heading.isEmpty ? String(text.prefix(50)) : String(heading.prefix(90)), text)) }
        }
        return (find(opf, "title").first?.stringValue ?? "", chapters)
    }

    private static let blocks: Set = ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "tr", "section", "dt", "dd", "figcaption", "br", "pre"]
    private static func words(_ node: XMLNode) -> String {
        if node.kind == .text { return (node.stringValue ?? "").replacing(#/\s+/#, with: " ") }
        let name = node.localName ?? ""
        if ["script", "style", "sup", "head", "nav", "svg"].contains(name) { return "" }
        let inside = (node.children ?? []).map(words).joined()
        return blocks.contains(name) ? "\n\n" + inside + "\n\n" : inside
    }

    /// Words on each slide and the speaker notes. shortcut: pictures and charts on slides are not seen, save the slides as a PDF for those
    private static func slides(_ file: URL, _ names: Set<String>) throws -> (String, [(title: String, text: String)]) {
        func links(_ part: String) -> [(id: String, type: String, target: String)] {
            let folder = part.split(separator: "/").dropLast().joined(separator: "/")
            return find(xml(file, folder + "/_rels/" + part.split(separator: "/").last! + ".rels"), "Relationship").map { (value($0, "Id"), value($0, "Type"), path(value($0, "Target"), from: part)) }
        }
        func lines(_ part: String) -> [String] {
            find(xml(file, part), "sp").filter { sp in !find(sp, "ph").contains { ["sldNum", "dt", "ftr"].contains(value($0, "type")) } }   // not the slide number, date or footer
                .flatMap { find($0, "p") }.map { find($0, "t").compactMap(\.stringValue).joined().trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        }
        let targets = Dictionary(links("ppt/presentation.xml").map { ($0.id, $0.target) }) { $1 }
        var out: [String] = []
        for (n, id) in find(xml(file, "ppt/presentation.xml"), "sldId").enumerated() {
            guard let part = id.attributes?.first(where: { $0.name?.hasSuffix(":id") == true })?.stringValue.flatMap({ targets[$0] }) else { continue }
            let table = find(xml(file, part), "tr").map { row in find(row, "tc").map { find($0, "t").compactMap(\.stringValue).joined() }.joined(separator: ", ") }
            let notes = links(part).first { $0.type.hasSuffix("/notesSlide") }.map { lines($0.target) } ?? []
            out.append((["Slide \(n + 1)."] + lines(part) + table + (notes.isEmpty ? [] : ["Speaker notes: " + notes.joined(separator: " ")])).joined(separator: "\n\n"))
        }
        guard out.contains(where: { $0.count > 12 }) else { throw Failure("I couldn't find any words on these slides. Save them as a PDF and add that instead.") }
        return ("", [("", out.joined(separator: "\n\n"))])
    }
}
