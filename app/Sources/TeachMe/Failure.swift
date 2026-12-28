import Foundation

/// An error whose text is shown to the user as is.
struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}
