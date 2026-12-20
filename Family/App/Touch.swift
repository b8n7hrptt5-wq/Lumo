import UIKit

@MainActor enum LumoTouch {
    enum Event { case select, send, success, warning }
    private static var last:TimeInterval = -1
    static func emit(_ kind:Event) {
        let now=ProcessInfo.processInfo.systemUptime
        guard UIApplication.shared.applicationState == .active,
              UserDefaults.standard.object(forKey:"lumo.touch") as? Bool != false,
              now-last > 0.11 else{return}
        last=now
        switch kind {
        case .select:UISelectionFeedbackGenerator().selectionChanged()
        case .send:UIImpactFeedbackGenerator(style:.light).impactOccurred()
        case .success:UINotificationFeedbackGenerator().notificationOccurred(.success)
        case .warning:UINotificationFeedbackGenerator().notificationOccurred(.warning)
        }
    }
}
