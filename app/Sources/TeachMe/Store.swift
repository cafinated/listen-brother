import Foundation

/// The app's own folder: added material, lessons and projects, one JSON file each. Deleting moves files to the Bin.
enum Store {
    static let root = CommandLine.arguments.contains("--check")
        ? URL.temporaryDirectory.appending(path: "teachme-check")   // tests never touch the real library
        : URL.applicationSupportDirectory.appending(path: "Teach Me")   // the app's first name; kept so saved lessons and their chats stay reachable

    static func file(_ kind: String, _ id: String, _ ext: String = "json") throws -> URL {
        guard ["docs", "lessons", "projects"].contains(kind), UUID(uuidString: id) != nil else { throw Failure("Bad library request.") }
        let folder = root.appending(path: kind)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: "\(id).\(ext)")
    }

    static func save(_ kind: String, _ id: String, _ json: String) throws { try Data(json.utf8).write(to: file(kind, id), options: .atomic) }

    static func load(_ kind: String, _ id: String) throws -> String {
        guard let text = try? String(contentsOf: file(kind, id), encoding: .utf8) else { throw Failure("This item is no longer in your library.") }
        return text
    }

    /// Only the small "meta" part of each file, so the list opens quickly.
    static func list(_ kind: String) -> [Any] {
        let files = (try? FileManager.default.contentsOfDirectory(at: root.appending(path: kind), includingPropertiesForKeys: nil)) ?? []
        return files.filter { $0.pathExtension == "json" }.compactMap {
            (try? JSONSerialization.jsonObject(with: Data(contentsOf: $0)) as? [String: Any])?["meta"]
        }
    }

    static func delete(_ kind: String, _ id: String) throws {
        for ext in ["json", "bin"] {
            let url = try file(kind, id, ext)
            if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.trashItem(at: url, resultingItemURL: nil) }
        }
    }

    /// Claude Code groups chats by folder, so each project gets its own and stays apart from other work.
    static func chatFolder(_ project: String) throws -> URL {
        let name = project.components(separatedBy: CharacterSet(charactersIn: "/:\\").union(.controlCharacters)).joined(separator: "-").trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        let folder = root.appending(path: "Claude chats").appending(path: name.isEmpty ? "No project" : String(name.prefix(80)))
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder
    }
}
