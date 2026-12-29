import Foundation

/// Asks the AI chosen in Settings. Claude and ChatGPT run through their own commands, on the plan the user is signed in with.
@MainActor
final class AI {
    typealias Picture = (label: String, jpeg: Data)
    private var running: [String: Process] = [:], requests: [String: Task<String, Error>] = [:], signIn: Process?   // by chat, so a question can be asked while a lesson is still being made

    /// Stops one chat, or everything.
    func cancel(_ session: String) {
        for (id, p) in running where session.isEmpty || id == session { p.terminate() }
        for (id, t) in requests where session.isEmpty || id == session { t.cancel() }
    }

    private static let places = ["/opt/homebrew/bin", "/usr/local/bin", NSHomeDirectory() + "/.local/bin", NSHomeDirectory() + "/.claude/local"]
    static func tool(_ id: String) -> String? {
        let found = id == "claude" ? places.map { $0 + "/claude" }
            : ["/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"] + places.map { $0 + "/codex" }
        return found.first(where: FileManager.default.isExecutableFile)
    }

    /// `live` gets Claude's words as they are written, or nil when it starts over.
    /// `ai` is { id, model, address }. `session` names the chat. With `resume`, the AI continues it and still knows the material.
    func ask(_ ai: [String: Any], _ prompt: String, pictures: [Picture], session: String, resume: Bool, name: String, folder: URL, live: @escaping (String?) -> Void) async throws -> [String: String] {
        let id = ai["id"] as? String ?? "claude", model = ai["model"] as? String ?? ""
        guard UUID(uuidString: session) != nil else { throw Failure("Bad chat id.") }
        guard model.wholeMatch(of: #/([A-Za-z0-9][A-Za-z0-9._:/\[\]\-]*)?/#) != nil else { throw Failure("“\(model)” isn't a valid model name. Check it in Settings.") }
        // If the Mac sleeps the connection dies silently, so stay awake.
        let awake = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "Preparing a lesson")
        defer { ProcessInfo.processInfo.endActivity(awake) }
        switch id {
        case "claude": return ["session": session, "text": try await claude(model, ai["effort"] as? String == "medium" ? "medium" : "low", prompt, pictures, session, resume, name, folder, live)]
        case "chatgpt": return try await chatGPT(model, prompt, pictures, session, resume, folder)
        default:
            if resume { throw Failure("Local models don't keep chats.") }   // the page then sends everything again
            let task = Task { try await Local.chat(ai["address"] as? String ?? "", model, prompt, pictures) }
            requests[session] = task; defer { requests[session] = nil }
            return ["session": "", "text": try await task.value]
        }
    }

    /// Measured on a 5 minute lesson: low effort starts in 1 minute, medium in 2, high in 4, with pictures nearly as good.
    private func claude(_ model: String, _ effort: String, _ prompt: String, _ pictures: [Picture], _ session: String, _ resume: Bool, _ name: String, _ folder: URL, _ live: @escaping (String?) -> Void) async throws -> String {
        guard let tool = Self.tool("claude") else { throw Failure("Claude Code isn't installed on this Mac. Open Settings to get it.") }
        var content: [[String: Any]] = pictures.flatMap { p -> [[String: Any]] in
            [["type": "text", "text": p.label],
             ["type": "image", "source": ["type": "base64", "media_type": "image/jpeg", "data": p.jpeg.base64EncodedString()]]]
        }
        content.append(["type": "text", "text": prompt])
        let input = try JSONSerialization.data(withJSONObject: ["type": "user", "message": ["role": "user", "content": content]]) + Data("\n".utf8)
        // No tools, plugins or settings: Claude only reads the text and answers.
        let events = try await run(tool, ["-p", "--model", model.isEmpty ? "opus" : model, "--safe-mode", "--tools", "", "--strict-mcp-config",
                                          resume ? "--resume" : "--session-id", session, "--name", "Listen Brother: " + name.prefix(80),
                                          "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--effort", effort,
                                          "--system-prompt", "You output only the JSON you are asked for."], input, folder, session, live)
        guard let result = events.last(where: { $0["type"] as? String == "result" }) else { throw Failure("Claude didn't answer. Check your internet connection and try again.") }
        let text = result["result"] as? String ?? ""
        if result["is_error"] as? Bool != true, !text.isEmpty { return text }
        throw Self.failure("Claude", text)
    }

    private func chatGPT(_ model: String, _ prompt: String, _ pictures: [Picture], _ session: String, _ resume: Bool, _ folder: URL) async throws -> [String: String] {
        guard let tool = Self.tool("chatgpt") else { throw Failure("The ChatGPT app isn't installed on this Mac. Open Settings to get it.") }
        let temp = URL.temporaryDirectory.appending(path: "pictures-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        // Read-only, no shell, web, plugins or personal settings: ChatGPT only reads the text and answers.
        var args = ["exec"] + (resume ? ["resume"] : []) + ["--json", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules", "--web-search", "disabled",
                    "--disable", "shell_tool", "-c", "sandbox_mode=\"read-only\"", "-c", "approval_policy=\"never\"", "-c", "project_doc_max_bytes=0"]
        if !model.isEmpty { args += ["--model", model] }
        for (n, p) in pictures.enumerated() {
            let file = temp.appending(path: "\(n + 1).jpg"); try p.jpeg.write(to: file); args += ["--image", file.path]
        }
        let labels = pictures.isEmpty ? "" : "The attached pictures, in order:\n" + pictures.enumerated().map { "\($0 + 1). \($1.label)" }.joined(separator: "\n") + "\n\n"
        let events = try await run(tool, args + ["--"] + (resume ? [session] : []) + ["-"], Data(("Output only the JSON you are asked for. Use no tools.\n\n" + labels + prompt).utf8), folder, session)
        let answers = events.compactMap { $0["item"] as? [String: Any] }.filter { $0["type"] as? String == "agent_message" }
        if let text = answers.last?["text"] as? String, !text.isEmpty {
            return ["session": events.compactMap { $0["thread_id"] as? String }.first ?? session, "text": text]
        }
        let problem = events.compactMap { ($0["error"] as? [String: Any])?["message"] as? String ?? $0["message"] as? String }.last
        throw problem.map { Self.failure("ChatGPT", $0) } ?? Failure("ChatGPT didn't answer. Check in Settings that it is connected, then try again.")
    }

    private static func failure(_ name: String, _ text: String) -> Failure {
        if ["login", "log in", "authenticat", "401", "unauthorized"].contains(where: text.localizedCaseInsensitiveContains) { return Failure("\(name) is signed out. Open Settings and press Connect.") }
        return Failure("\(name) couldn't answer. " + text)
    }

    /// Runs a command and returns the JSON lines it prints. Pieces of an answer go to `live` instead.
    private func run(_ tool: String, _ args: [String], _ input: Data, _ folder: URL, _ session: String, _ live: @escaping (String?) -> Void = { _ in }) async throws -> [[String: Any]] {
        let p = Self.process(tool, args), stdin = Pipe(), stdout = Pipe()
        p.currentDirectoryURL = folder
        (p.standardInput, p.standardOutput, p.standardError) = (stdin, stdout, FileHandle.nullDevice)
        running[session]?.terminate()
        try p.run()
        running[session] = p
        var late = false
        let timeout = Task { try await Task.sleep(for: .seconds(1800), clock: .suspending); late = true; p.terminate() }
        defer { if running[session] === p { running[session] = nil }; timeout.cancel() }
        Task.detached { try? stdin.fileHandleForWriting.write(contentsOf: input); try? stdin.fileHandleForWriting.close() }
        let events = await Task.detached { () -> [[String: Any]] in
            var rest = Data(), events: [[String: Any]] = [], words = "", sent = Date()
            func send() { let part = words; words = ""; sent = Date(); if !part.isEmpty { DispatchQueue.main.async { live(part) } } }
            while case let new = stdout.fileHandleForReading.availableData, !new.isEmpty {
                rest += new
                while let end = rest.firstIndex(of: UInt8(ascii: "\n")) {
                    let line = rest[rest.startIndex..<end]; rest = Data(rest[(end + 1)...])
                    guard let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
                    guard o["type"] as? String == "stream_event", let e = o["event"] as? [String: Any] else { events.append(o); continue }
                    if e["type"] as? String == "message_start" { words = ""; DispatchQueue.main.async { live(nil) } }
                    if let text = (e["delta"] as? [String: Any])?["text"] as? String { words += text }
                    if Date().timeIntervalSince(sent) > 0.5 { send() }
                }
            }
            send()
            if let o = try? JSONSerialization.jsonObject(with: rest) as? [String: Any] { events.append(o) }
            return events
        }.value
        p.waitUntilExit()
        if p.terminationReason == .uncaughtSignal || p.terminationStatus == 143 {
            throw Failure(late ? "That took too long, so I stopped waiting. Try again, or choose less time." : "Stopped.")
        }
        return events
    }

    nonisolated private static func process(_ tool: String, _ args: [String]) -> Process {
        let p = Process(), folders = [(tool as NSString).deletingLastPathComponent, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]
        (p.executableURL, p.arguments) = (URL(fileURLWithPath: tool), args)
        p.environment = ProcessInfo.processInfo.environment.merging(["PATH": folders.joined(separator: ":")]) { $1 }
        return p
    }

    // MARK: Settings

    private static func quick(_ tool: String, _ args: [String]) async -> (ok: Bool, text: String) {
        await Task.detached {
            let p = process(tool, args), pipe = Pipe()
            (p.standardInput, p.standardOutput, p.standardError) = (FileHandle.nullDevice, pipe, args.first == "debug" ? FileHandle.nullDevice : pipe)
            guard (try? p.run()) != nil else { return (false, "") }
            let timeout = Task { try await Task.sleep(for: .seconds(15)); p.terminate() }
            let text = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
            p.waitUntilExit(); timeout.cancel()
            return (p.terminationStatus == 0, text)
        }.value
    }
    private static func json(_ text: String) -> [String: Any] {
        guard let a = text.firstIndex(of: "{"), let b = text.lastIndex(of: "}") else { return [:] }
        return (try? JSONSerialization.jsonObject(with: Data(text[a...b].utf8)) as? [String: Any]) ?? [:]
    }

    static func claudeStatus() async -> [String: Any] {
        guard let tool = tool("claude") else { return ["installed": false, "connected": false] }
        let status = json(await quick(tool, ["auth", "status"]).text)
        return ["installed": true, "connected": status["loggedIn"] as? Bool ?? false, "plan": status["subscriptionType"] as? String ?? ""]
    }

    static func chatGPTStatus() async -> [String: Any] {
        guard let tool = tool("chatgpt") else { return ["installed": false, "connected": false] }
        async let login = quick(tool, ["login", "status"]), list = quick(tool, ["debug", "models"])
        let models = (json(await list.text)["models"] as? [[String: Any]] ?? []).filter { $0["visibility"] as? String == "list" }
            .map { ["id": $0["slug"] as? String ?? "", "name": $0["display_name"] as? String ?? ""] }
        return ["installed": true, "connected": await login.ok, "models": models]
    }

    /// Opens the AI's own sign-in page in the browser and waits for it to finish. The app never sees a password.
    func connect(_ id: String) async throws -> Bool {
        guard let tool = Self.tool(id) else { throw Failure("It isn't installed yet.") }
        signIn?.terminate()
        let p = Self.process(tool, id == "claude" ? ["auth", "login"] : ["login"])
        (p.standardInput, p.standardOutput, p.standardError) = (FileHandle.nullDevice, FileHandle.nullDevice, FileHandle.nullDevice)
        try p.run(); signIn = p
        let timeout = Task { try await Task.sleep(for: .seconds(300)); p.terminate() }
        defer { timeout.cancel() }
        await Task.detached { p.waitUntilExit() }.value
        return p.terminationStatus == 0
    }
}

/// Models on this Mac, through Ollama or any server that speaks the OpenAI format (LM Studio and others).
enum Local {
    static let ollama = "http://localhost:11434"

    static func url(_ address: String, _ path: String) throws -> URL {
        var base = address.trimmingCharacters(in: .whitespaces)
        while base.hasSuffix("/") { base.removeLast() }
        if base.hasSuffix("/v1") { base.removeLast(3) }
        guard let url = URL(string: base + path), ["http", "https"].contains(url.scheme), url.host() != nil else { throw Failure("“\(address)” isn't a valid address. It should look like http://localhost:1234") }
        return url
    }

    static func post(_ address: String, _ path: String, _ body: [String: Any], timeout: Double = 900) async throws -> Data {
        var r = URLRequest(url: try url(address, path), timeoutInterval: timeout)
        r.httpMethod = "POST"; r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try JSONSerialization.data(withJSONObject: body)
        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: r) } catch {
            if Task.isCancelled || (error as? URLError)?.code == .cancelled { throw Failure("Stopped.") }
            throw Failure("I couldn't reach the model at \(address). Is it running?")
        }
        guard let code = (response as? HTTPURLResponse)?.statusCode, code < 400 else { throw Failure("The model refused: " + String(decoding: data.prefix(300), as: UTF8.self)) }
        return data
    }

    /// Installed models and their size in bytes (0 when the server doesn't say), or nil when nothing answers there.
    static func models(_ address: String) async -> [String: Any]? {
        func get(_ path: String) async -> [String: Any]? {
            guard let url = try? url(address, path), let (data, r) = try? await URLSession.shared.data(for: URLRequest(url: url, timeoutInterval: 3)), (r as? HTTPURLResponse)?.statusCode == 200 else { return nil }
            return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        }
        func sizes(_ list: Any?, _ key: String) -> [String: Any] {
            Dictionary((list as? [[String: Any]] ?? []).map { ($0[key] as? String ?? "", $0["size"] as? Int ?? 0) }) { $1 }
        }
        if let tags = await get("/api/tags") { return ["ollama": true, "models": sizes(tags["models"], "name")] }
        if let list = await get("/v1/models") { return ["ollama": false, "models": sizes(list["data"], "id")] }
        return nil
    }

    private static func reply(_ data: Data) -> [String: Any] { (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:] }
    private static func sees(_ address: String, _ model: String) async throws -> Bool {
        (reply(try await post(address, "/api/show", ["model": model]))["capabilities"] as? [String])?.contains("vision") == true
    }

    /// The words in a picture, as plain text. Empty when the model finds none.
    static func read(_ jpeg: Data, _ address: String, _ model: String) async throws -> String {
        guard let server = await models(address) else { throw Failure("I couldn't reach the model that reads pictures at \(address). Is it running? You can also go back to Apple in Settings, under Text in pictures.") }
        // Models made only for reading text know their own short command and nothing else.
        let ask = model.contains("glm-ocr") ? "Text Recognition:" : model.contains("deepseek-ocr") ? "Free OCR." : "Write out all the text in this picture, word for word, in the order a person would read it. Give only that text, with no comments. If there is no text, answer with nothing."
        let picture = jpeg.base64EncodedString(), message: [String: Any]?
        if server["ollama"] as? Bool == true {
            guard try await sees(address, model) else { throw Failure("“\(model)” can't see pictures. Choose another model in Settings, under Text in pictures.") }
            let data = try await post(address, "/api/chat", ["model": model, "messages": [["role": "user", "content": ask, "images": [picture]]], "stream": false, "options": ["num_ctx": 20480, "num_predict": 8000, "temperature": 0]])   // a limit, because small models can repeat themselves for ever
            message = reply(data)["message"] as? [String: Any]
        } else {
            let content: [[String: Any]] = [["type": "image_url", "image_url": ["url": "data:image/jpeg;base64," + picture]], ["type": "text", "text": ask]]
            let data = try await post(address, "/v1/chat/completions", ["model": model, "messages": [["role": "user", "content": content]], "max_tokens": 8000, "temperature": 0])
            message = (reply(data)["choices"] as? [[String: Any]])?.first?["message"] as? [String: Any]
        }
        guard let text = message?["content"] as? String else { throw Failure("The model that reads pictures gave an answer I don't understand. Try another one in Settings.") }
        return plain(text)
    }
    /// These models often answer in Markdown or HTML tables, which would be read aloud as signs.
    private static func plain(_ text: String) -> String {
        text.replacing(#/(?m)^[ \t]*(?:```.*|[ \t:|\-]*-{3}[ \t:|\-]*)$/#, with: "").replacing(#/<\/(?:tr|p|div)>|<br\s*\/?>/#, with: "\n").replacing(#/<\/t[dh]>\s*(?=<t[dh])/#, with: ", ").replacing(#/<\/?[a-z][^<>]*>/#, with: "")
            .replacing(#/(?m)^[ \t]*(?:#{1,6}[ \t]+|\|[ \t]*)|[ \t]*\|[ \t]*$/#, with: "").replacing(#/[ \t]*\|[ \t]*/#, with: ", ").replacing(#/\*\*|__/#, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func chat(_ address: String, _ model: String, _ prompt: String, _ pictures: [AI.Picture] = []) async throws -> String {
        guard let server = await models(address) else { throw Failure("I couldn't reach the model at \(address). Is it running?") }
        let text: String?
        if server["ollama"] as? Bool == true {
            // Ollama silently cuts text that is longer than its window, so ask for one that fits.
            let window = prompt.count / 3 + 6000
            guard window <= 65536 else { throw Failure("This is too long for a model on this Mac. Use a shorter part, or choose Claude or ChatGPT in Settings.") }
            var message: [String: Any] = ["role": "user", "content": prompt]
            if !pictures.isEmpty, try await sees(address, model) {
                message["images"] = pictures.map { $0.jpeg.base64EncodedString() }
            }
            let data = try await post(address, "/api/chat", ["model": model, "messages": [message], "stream": false, "format": "json", "options": ["num_ctx": max(8192, window)]])
            text = (reply(data)["message"] as? [String: Any])?["content"] as? String
        } else {   // shortcut: text only, send pictures too if someone uses a picture model outside Ollama
            let data = try await post(address, "/v1/chat/completions", ["model": model, "messages": [["role": "user", "content": prompt]]])
            text = ((reply(data)["choices"] as? [[String: Any]])?.first?["message"] as? [String: Any])?["content"] as? String
        }
        guard let text, !text.isEmpty else { throw Failure("The model on this Mac gave an empty answer. Try a larger one.") }
        return text
    }

    /// Downloads a model through Ollama.
    @MainActor static func install(_ address: String, _ model: String, _ progress: @escaping (Double) -> Void) async throws {
        var r = URLRequest(url: try url(address, "/api/pull"), timeoutInterval: 300)
        r.httpMethod = "POST"; r.httpBody = try JSONSerialization.data(withJSONObject: ["model": model])
        let (lines, _) = try await URLSession.shared.bytes(for: r)
        var done = false
        for try await line in lines.lines {
            guard let o = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { continue }
            if let error = o["error"] as? String { throw Failure("Ollama couldn't install it: " + error) }
            if let total = o["total"] as? Double, total > 50e6 { progress((o["completed"] as? Double ?? 0) / total) }   // the weights, not the small side files
            done = o["status"] as? String == "success"
        }
        if !done { throw Failure("The download stopped early. Press Install to continue it.") }
    }
}
