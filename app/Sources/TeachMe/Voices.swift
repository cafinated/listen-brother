import AVFoundation
import FluidAudio

/// Every voice the app can speak with. Each engine loads the first time it is used.
@MainActor
final class Voices {
    private var kokoro: Task<KokoroAneManager, Error>?, pocket: Task<PocketTtsManager, Error>?, paradee: Task<ParadeeManager, Error>?
    private static let models = FileManager.default.homeDirectoryForCurrentUser.appending(path: ".cache/fluidaudio/Models")

    private struct Engine { let id, name, about, folder: String; let bytes: Int; let speakers: [(String, String)] }
    private static let engines = [
        Engine(id: "kokoro", name: "Kokoro", about: "The most natural for long listening. English.", folder: "kokoro-82m-coreml/ANE-v3", bytes: 1_300_000_000,
               speakers: KokoroAneConstants.englishVoices.filter { "ab".contains($0.first!) }.map { ($0, named($0)) }),
        Engine(id: "pocket", name: "Pocket", about: "Expressive, with character voices. English.", folder: "pocket-tts-coreml/v2.1/english_2026-10", bytes: 529_000_000,
               speakers: ["alba", "anna", "charles", "cosette", "eponine", "eve", "fantine", "george", "jane", "javert", "jean", "marius", "mary", "michael", "paul", "vera"].map { ($0, $0.capitalized) }),
        Engine(id: "paradee", name: "Paradee", about: "Tiny, and also speaks Hindi. Less natural than Kokoro.", folder: "paradee-8m-coreml/v1.3", bytes: 15_700_000,
               speakers: ParadeeVoice.allCases.map { ($0.rawValue, named($0.rawValue)) }),
    ]
    /// af_bella → Bella, American woman
    private static func named(_ id: String) -> String {
        let place = ["a": "American", "b": "British", "h": "Hindi", "f": "French", "e": "Spanish"][String(id.prefix(1))] ?? ""
        return id.dropFirst(3).capitalized + ", " + place + (id.dropFirst().first == "f" ? " woman" : " man")
    }

    nonisolated static func size(_ folder: URL) -> Int {
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: [.fileSizeKey])
        return (files?.allObjects as? [URL] ?? []).reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
    }

    static func list() -> [[String: Any]] {
        let own = engines.map { e -> [String: Any] in
            let size = size(models.appending(path: e.folder)), installed = size > e.bytes * 9 / 10
            return ["id": e.id, "name": e.name, "about": e.about, "bytes": installed ? size : e.bytes, "installed": installed, "speakers": e.speakers.map { ["id": $0.0, "name": $0.1] }]
        }
        let apple = AVSpeechSynthesisVoice.speechVoices().filter { v in
            ["en", "hi"].contains(v.language.prefix(2)) && !v.voiceTraits.contains(.isNoveltyVoice) && !v.identifier.contains("eloquence")
        }.sorted { ($1.quality.rawValue, $0.name) < ($0.quality.rawValue, $1.name) }
        let speakers = apple.map { v -> [String: String] in
            let extra = v.quality == .premium ? ", premium" : v.quality == .enhanced ? ", enhanced" : ""
            return ["id": v.identifier, "name": v.name + ", " + (Locale(identifier: "en").localizedString(forIdentifier: v.language) ?? v.language) + extra]
        }
        return own + [["id": "apple", "name": "Apple voices", "about": "Come with your Mac, with Indian English and Hindi. More robotic.", "bytes": 0, "installed": true, "speakers": speakers]]
    }

    private func once<T>(_ slot: ReferenceWritableKeyPath<Voices, Task<T, Error>?>, _ make: @escaping () async throws -> T) async throws -> T {
        let task = self[keyPath: slot] ?? Task { try await make() }
        self[keyPath: slot] = task
        do { return try await task.value } catch { self[keyPath: slot] = nil; throw error }
    }
    private func readyKokoro() async throws -> KokoroAneManager { try await once(\.kokoro) { let m = KokoroAneManager(defaultVoice: "af_bella", version: .v3); try await m.initialize(); return m } }
    private func readyPocket() async throws -> PocketTtsManager { try await once(\.pocket) { let m = PocketTtsManager(); try await m.initialize(); return m } }
    private func readyParadee() async throws -> ParadeeManager { try await once(\.paradee) { let m = ParadeeManager(); try await m.initialize(); return m } }

    /// Speaks with { engine, speaker } or, for one the user added, { engine: "added", address, model, speaker }. Returns a WAV file. Empty text only loads the voice.
    func say(_ text: String, _ voice: [String: Any]) async throws -> Data {
        let speaker = voice["speaker"] as? String ?? ""
        switch voice["engine"] as? String ?? "kokoro" {
        case "kokoro":
            let m = try await readyKokoro(); return text.isEmpty ? Data() : try await m.synthesize(text: text, voice: speaker.isEmpty ? "af_bella" : speaker)
        case "pocket":
            let m = try await readyPocket(); return text.isEmpty ? Data() : try await m.synthesize(text: text, voice: speaker)
        case "paradee":
            let m = try await readyParadee(); return text.isEmpty ? Data() : try AudioWAV.data(from: try await m.synthesize(text: text, voice: ParadeeVoice(rawValue: speaker) ?? .afHeart), sampleRate: 24000)
        case "apple": return text.isEmpty ? Data() : try await apple(text, speaker)
        default:
            if text.isEmpty { return Data() }
            let wav = try await Local.post(voice["address"] as? String ?? "", "/v1/audio/speech", ["model": voice["model"] as? String ?? "", "voice": speaker, "input": text, "response_format": "wav"], timeout: 120)
            guard wav.starts(with: Data("RIFF".utf8)) else { throw Failure("That voice server didn't send WAV audio.") }
            return wav
        }
    }

    /// Downloads the engine's files, then loads it.
    func install(_ id: String, _ progress: @escaping (Double) -> Void) async throws {
        guard let e = Self.engines.first(where: { $0.id == id }) else { throw Failure("Unknown voice.") }
        let folder = Self.models.appending(path: e.folder)
        let watch = Task { while !Task.isCancelled { progress(Double(await Task.detached { Self.size(folder) }.value) / Double(e.bytes)); try await Task.sleep(for: .seconds(1)) } }
        defer { watch.cancel() }
        _ = try await say("", ["engine": id])
    }

    private func apple(_ text: String, _ id: String) async throws -> Data {
        guard let voice = AVSpeechSynthesisVoice(identifier: id) else { throw Failure("That Apple voice is no longer on this Mac. Choose another in Settings.") }
        let speech = AVSpeechUtterance(string: text), synth = AVSpeechSynthesizer(); speech.voice = voice
        var samples: [Float] = [], rate = 22050.0, done: CheckedContinuation<Data, Error>?
        func finish(_ result: Result<Data, Error>) { done?.resume(with: result); done = nil }
        let timeout = Task { try await Task.sleep(for: .seconds(30)); finish(.failure(Failure("The Apple voice didn't answer."))) }
        defer { timeout.cancel(); synth.stopSpeaking(at: .immediate) }
        return try await withCheckedThrowingContinuation { c in
            done = c
            synth.write(speech) { buffer in
                guard let b = buffer as? AVAudioPCMBuffer else { return }
                let n = Int(b.frameLength), hz = b.format.sampleRate
                let part = b.floatChannelData.map { Array(UnsafeBufferPointer(start: $0[0], count: n)) }
                    ?? b.int16ChannelData.map { UnsafeBufferPointer(start: $0[0], count: n).map { Float($0) / 32768 } } ?? []
                DispatchQueue.main.async {
                    if n > 0 { samples += part; rate = hz } else { finish(Result { try AudioWAV.data(from: samples, sampleRate: rate, normalize: false) }) }
                }
            }
        }
    }
}
