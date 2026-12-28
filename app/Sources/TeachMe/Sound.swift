import AVFoundation
import Speech

/// Writes spoken parts one after another into an audio file for a phone or car.
@MainActor
enum Recorder {
    static func write(_ parts: Int, to url: URL, gap: Double, _ part: (Int) async throws -> Data, _ progress: (Double) -> Void) async throws {
        let temp = URL.temporaryDirectory.appending(path: UUID().uuidString), wav = temp.appendingPathExtension("wav"), draft = temp.appendingPathExtension("m4a")
        defer { for f in [wav, draft] { try? FileManager.default.removeItem(at: f) } }
        var out: AVAudioFile?, convert: AVAudioConverter?, problem: Error?
        for i in 0..<parts {
            try Task.checkCancellation()
            do { try await part(i).write(to: wav) } catch { problem = error; continue }   // the player skips a part it can't say, so does this
            let clip = try AVAudioFile(forReading: wav), from = clip.processingFormat
            if out == nil { out = try AVAudioFile(forWriting: draft, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: from.sampleRate, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 64000]) }
            guard let to = out?.processingFormat, let sound = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: AVAudioFrameCount(clip.length)),
                  let silence = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(to.sampleRate * gap)) else { throw Failure("I couldn't write the audio file.") }
            try clip.read(into: sound)
            if from == to { try out?.write(from: sound) } else {   // two voices can come at different rates
                if convert?.inputFormat != from { convert = AVAudioConverter(from: from, to: to) }
                guard let convert, let same = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(clip.length) * to.sampleRate / from.sampleRate) + 1024) else { throw Failure("I couldn't write the audio file.") }
                convert.reset(); var given = false, failed: NSError?
                convert.convert(to: same, error: &failed) { _, state in state.pointee = given ? .endOfStream : .haveData; defer { given = true }; return given ? nil : sound }
                if let failed { throw failed }
                try out?.write(from: same)
            }
            silence.frameLength = silence.frameCapacity; memset(silence.floatChannelData![0], 0, Int(silence.frameLength) * 4)
            try out?.write(from: silence)
            progress(Double(i + 1) / Double(parts))
        }
        guard out != nil else { throw problem ?? Failure("There is nothing to save.") }
        out = nil   // closes the file
        _ = try? FileManager.default.removeItem(at: url)   // the save panel already asked about replacing
        try FileManager.default.moveItem(at: draft, to: url)
    }
}

/// Turns a spoken question into text with Apple's speech recognition, on this Mac where the language allows it.
@MainActor
final class Ear {
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?

    func start(_ language: String, _ heard: @escaping (String) -> Void) async throws {
        stop()
        guard await AVCaptureDevice.requestAccess(for: .audio) else { throw Failure("Listen Brother may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone.") }
        guard await withCheckedContinuation({ c in Ear.ask { c.resume(returning: $0) } }) else { throw Failure("Listen Brother may not turn speech into text. Allow it in System Settings, Privacy & Security, Speech Recognition.") }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)), recognizer.isAvailable else { throw Failure("Speech recognition isn't available right now. Type your question instead.") }
        let r = SFSpeechAudioBufferRecognitionRequest(), input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else { throw Failure("I can't find a microphone.") }
        r.shouldReportPartialResults = true; r.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        Ear.tap(input, format, r)
        engine.prepare(); try engine.start(); request = r
        task = recognizer.recognitionTask(with: r) { result, _ in if let text = result?.bestTranscription.formattedString { DispatchQueue.main.async { heard(text) } } }
    }
    func stop() {
        guard request != nil else { return }
        engine.stop(); engine.inputNode.removeTap(onBus: 0); request?.endAudio(); task?.cancel(); (request, task) = (nil, nil)
    }
    // These run on Apple's own threads, so they must not belong to the main one.
    nonisolated private static func ask(_ done: @escaping @Sendable (Bool) -> Void) { SFSpeechRecognizer.requestAuthorization { done($0 == .authorized) } }
    nonisolated private static func tap(_ input: AVAudioInputNode, _ format: AVAudioFormat, _ r: SFSpeechAudioBufferRecognitionRequest) { input.installTap(onBus: 0, bufferSize: 2048, format: format) { buffer, _ in r.append(buffer) } }
}
