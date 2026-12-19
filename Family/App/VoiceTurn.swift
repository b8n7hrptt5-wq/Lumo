import Foundation

/// Both a deliberate release and a final recognition result are needed to send.
struct VoiceTurn {
    enum Phase { case idle, preparing, listening, ready, finishing }
    enum Outcome: Equatable { case wait, cancel, empty, send(String), edit(String) }
    private(set) var phase: Phase = .idle
    private var transcript = ""

    mutating func begin() {
        transcript = ""
        phase = .preparing
    }
    mutating func started() {
        if phase == .preparing { phase = .listening }
    }
    mutating func recognize(_ text: String, final: Bool) -> Outcome {
        guard phase == .listening || phase == .finishing else { return .wait }
        let line = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !line.isEmpty || final { transcript = line }
        guard final else { return .wait }
        if phase == .finishing { return complete() }
        phase = .ready
        return .wait
    }
    mutating func release(cancel: Bool) -> Outcome {
        guard phase != .idle else { return .wait }
        if cancel || phase == .preparing {
            self = VoiceTurn()
            return .cancel
        }
        if phase == .ready { return complete() }
        phase = .finishing
        return .wait
    }
    mutating func timeout() -> Outcome {
        guard phase == .finishing else { return .wait }
        return complete(edit: true)
    }
    private mutating func complete(edit: Bool = false) -> Outcome {
        let text = transcript
        self = VoiceTurn()
        if text.isEmpty { return .empty }
        return edit || text.count > 600 ? .edit(text) : .send(text)
    }
}
