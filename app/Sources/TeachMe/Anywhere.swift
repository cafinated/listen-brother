import AppKit
import Carbon.HIToolbox

/// Ways into the app from other apps: the "Listen with Listen Brother" service, listenbrother:// links and the screen shortcut.
@MainActor
final class Anywhere: NSObject {
    static let shared = Anywhere()
    private var inbox: [String] = []

    func start() {
        NSRegisterServicesProvider(self, "Listen Brother")
        NSUpdateDynamicServices()
        var type = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)), key: EventHotKeyRef?
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { Bridge.shared.page("readScreen()") }; return noErr }, 1, &type, nil, nil)
        RegisterEventHotKey(UInt32(kVK_ANSI_L), UInt32(controlKey | cmdKey), EventHotKeyID(signature: 0x4C42524F, id: 1), GetApplicationEventTarget(), 0, &key)   // Control Command L
    }

    /// Any website can open such a link, so it only fills the box. Nothing starts until the user presses Start.
    func open(_ url: URL) {
        guard url.scheme == "listenbrother", let link = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "url" })?.value,
              link.count < 4000, let target = URL(string: link), ["http", "https"].contains(target.scheme?.lowercased()) else { return }
        receive(link)
    }
    @objc func listen(_ board: NSPasteboard, userData: String, error: AutoreleasingUnsafeMutablePointer<NSString>) {
        if let text = board.string(forType: .string), !text.isEmpty { receive(text) }
    }
    private func receive(_ text: String) { inbox.append(text); NSApp.activate(); Bridge.shared.page("window.arrived?.()") }
    func take() -> [String] { defer { inbox = [] }; return inbox }

    /// The user drags over part of the screen. Returns its picture, or nil when they press Escape.
    func grab() async throws -> Data? {
        guard CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() else { throw Failure("macOS has to allow this once. In System Settings, Privacy & Security, Screen & System Audio Recording, turn on Listen Brother. Then open the app again.") }
        let file = URL.temporaryDirectory.appending(path: UUID().uuidString + ".png"), wasFront = NSApp.isActive
        defer { try? FileManager.default.removeItem(at: file); if wasFront { NSApp.unhide(nil); NSApp.activate() } }
        if wasFront { NSApp.hide(nil); try await Task.sleep(for: .milliseconds(400)) }   // so it doesn't cover what they want read
        let p = Process(); (p.executableURL, p.arguments) = (URL(fileURLWithPath: "/usr/sbin/screencapture"), ["-i", "-x", file.path])
        try p.run(); await Task.detached { p.waitUntilExit() }.value
        return try? Data(contentsOf: file)
    }
}
