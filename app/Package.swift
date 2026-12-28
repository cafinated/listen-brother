// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "TeachMe",
    platforms: [.macOS(.v26)],
    dependencies: [
        .package(url: "https://github.com/FluidInference/FluidAudio.git", exact: "0.18.8", traits: ["NemoTextProcessing", "TTS"])
    ],
    targets: [.executableTarget(name: "TeachMe", dependencies: ["FluidAudio"])],
    swiftLanguageModes: [.v5]
)
