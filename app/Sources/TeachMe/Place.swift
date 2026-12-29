import AppKit

/// One copy of the app on a Mac: it runs only from the Applications folder, and a newer version takes the place of an older one.
@MainActor
enum Place {
    enum Step: Equatable { case run, openInstalled, move(replacing: String?), drag }
    static let home = URL(filePath: "/Applications/Listen Brother.app")

    static func version(_ app: URL) -> String? { NSDictionary(contentsOf: app.appending(path: "Contents/Info.plist"))?["CFBundleShortVersionString"] as? String }

    static func step(_ here: URL, _ home: URL) -> Step {
        if here.resolvingSymlinksInPath().path.lowercased() == home.resolvingSymlinksInPath().path.lowercased() { return .run }
        let old = version(home)
        if let old, old.compare(version(here) ?? "", options: .numeric) != .orderedAscending { return .openInstalled }
        return here.path.contains("/AppTranslocation/") ? .drag : .move(replacing: old)   // macOS runs a fresh download from a hidden read-only place, which only the Finder can end
    }

    /// Puts this copy in Applications. The older one goes to the Bin, and comes back if the move fails.
    @discardableResult static func move(_ here: URL, to home: URL) throws -> URL? {
        var binned: NSURL?; let files = FileManager.default
        if files.fileExists(atPath: home.path) { try files.trashItem(at: home, resultingItemURL: &binned) }
        do { try files.moveItem(at: here, to: home) } catch { if let binned { try? files.moveItem(at: binned as URL, to: home) }; throw error }
        return binned as URL?
    }

    /// True when this copy may start.
    static func settle() -> Bool {
        let here = Bundle.main.bundleURL
        switch step(here, home) {
        case .run: DispatchQueue.main.asyncAfter(deadline: .now() + 2) { offerToBin(extras()) }; return true
        case .openInstalled: reopen()
        case .drag: drag()
        case .move(let old):
            let title = old.map { "Replace version \($0) with \(version(here) ?? "this one")?" } ?? "Move Listen Brother to Applications?"
            guard ask(title, "It runs only from the Applications folder, so there is never more than one version. Your history and projects stay.", old == nil ? "Move to Applications" : "Replace", "Quit") else { break }
            guard quitOthers() else { _ = ask("Listen Brother is still open", "Quit the other version, then open this one again.", "OK"); break }
            do { try move(here, to: home); reopen() } catch { drag() }
        }
        NSApp.terminate(nil); return false
    }

    private static func ask(_ title: String, _ text: String, _ buttons: String...) -> Bool {
        let alert = NSAlert(); (alert.messageText, alert.informativeText) = (title, text); buttons.forEach { alert.addButton(withTitle: $0) }
        NSApp.activate(); return alert.runModal() == .alertFirstButtonReturn
    }
    private static func drag() {
        if ask("Drag Listen Brother into Applications", "It runs only from there, so there is never more than one version. If your Mac asks, choose Replace. Then open it from Applications.", "Show Applications", "Quit") { NSWorkspace.shared.open(home.deletingLastPathComponent()) }
    }
    /// Opens the copy in Applications once this one has ended. Before that, macOS would only bring this one to the front.
    private static func reopen() {
        let p = Process(); p.executableURL = URL(filePath: "/bin/sh")
        p.arguments = ["-c", "while /bin/kill -0 \"$0\" 2>/dev/null; do /bin/sleep 0.1; done; /usr/bin/open \"$1\"", "\(getpid())", home.path]; try? p.run()
    }
    private static func quitOthers() -> Bool {
        let others = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "").filter { $0 != .current }
        others.forEach { $0.terminate() }; let end = Date.now + 5
        while others.contains(where: { !$0.isTerminated }), .now < end { RunLoop.current.run(until: .now + 0.1) }
        return others.allSatisfy(\.isTerminated)
    }

    /// Copies elsewhere, such as an old one in Downloads.
    private static func extras() -> [URL] {
        NSWorkspace.shared.urlsForApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "").filter { step($0, home) != .run && !$0.path.contains("/.Trash") && !$0.path.hasPrefix("/Volumes/") }
    }
    private static func offerToBin(_ copies: [URL]) {
        guard !copies.isEmpty, ask(copies.count == 1 ? "There is another copy of Listen Brother" : "There are \(copies.count) other copies of Listen Brother",
            copies.map { "Version \(version($0) ?? "unknown") in \($0.deletingLastPathComponent().path)" }.joined(separator: "\n") + "\n\nYour history and projects stay.", "Move to Bin", "Not Now") else { return }
        let left = copies.filter { (try? FileManager.default.trashItem(at: $0, resultingItemURL: nil)) == nil }
        if !left.isEmpty { NSWorkspace.shared.activateFileViewerSelecting(left) }   // macOS didn't allow it, so the user can do it in the Finder
    }

    /// Runs the rules on throwaway folders.
    static func test() throws -> String {
        let dir = URL.temporaryDirectory.appending(path: "place-\(UUID().uuidString)"), files = FileManager.default; defer { try? files.removeItem(at: dir) }
        func app(_ path: String, _ version: String) throws -> URL {
            let url = dir.appending(path: path); try files.createDirectory(at: url.appending(path: "Contents"), withIntermediateDirectories: true)
            try NSDictionary(dictionary: ["CFBundleShortVersionString": version]).write(to: url.appending(path: "Contents/Info.plist")); return url
        }
        let home = dir.appending(path: "Applications/A.app"), new = try app("Downloads/A.app", "1.10"), hidden = try app("AppTranslocation/A.app", "1.10")
        try files.createDirectory(at: home.deletingLastPathComponent(), withIntermediateDirectories: true)
        var bad: [String] = []; func expect(_ name: String, _ ok: Bool) { if !ok { bad.append(name) } }
        expect("first install", step(new, home) == .move(replacing: nil)); expect("fresh download", step(hidden, home) == .drag)
        _ = try app("Applications/A.app", "1.9")
        expect("runs at home", step(home, home) == .run); expect("newer replaces older", step(new, home) == .move(replacing: "1.9"))
        expect("older opens newer", step(try app("Old/A.app", "1.2"), home) == .openInstalled)
        if let binned = try move(new, to: home) { try files.removeItem(at: binned) }; expect("moved", version(home) == "1.10" && !files.fileExists(atPath: new.path)); expect("same version", step(hidden, home) == .openInstalled)
        try? move(dir.appending(path: "missing.app"), to: home); expect("failed move puts the old one back", version(home) == "1.10")
        return bad.isEmpty ? "place OK" : "place FAILED: " + bad.joined(separator: ", ")
    }
}
