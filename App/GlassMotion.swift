import AppKit
import QuartzCore

// Animate only the presentation layer. WebKit's measured hit targets remain
// authoritative even when the user taps before the spring has settled.
@MainActor
func presentGlass(_ view: NSView, x: CGFloat, y: CGFloat) {
    var old:CALayer?
    if #available(macOS 26.0,*),let current=view as? ToolGlass {
        current.departure=CATransform3DMakeTranslation(x,y,0)
        for case let last as ToolGlass in view.superview?.subviews ?? [] where last.retiring && last.identifier == view.identifier {
            old=last.layer?.presentation()
            last.removeFromSuperview()
        }
    }
    guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
    view.wantsLayer = true
    guard let layer = view.layer else { return }
    let reveal = CABasicAnimation(keyPath: "opacity")
    reveal.fromValue = old?.opacity ?? 0.06
    reveal.toValue = 1
    reveal.duration = 0.125
    layer.add(reveal, forKey: "luma.reveal")
    let lift = CASpringAnimation(keyPath: "transform")
    lift.mass = 1
    lift.stiffness = 430
    lift.damping = 33
    lift.fromValue = NSValue(caTransform3D: old?.transform ?? CATransform3DScale(CATransform3DMakeTranslation(x, y, 0), 0.93, 0.93, 1))
    lift.toValue = NSValue(caTransform3D: CATransform3DIdentity)
    lift.duration = lift.settlingDuration
    layer.add(lift, forKey: "luma.arrival")
}

// Hit testing must switch back to the book on the first frame of dismissal.
@available(macOS 26.0,*)
@MainActor final class ToolGlass:NSGlassEffectView {
    var retiring=false
    var departure=CATransform3DIdentity
    override func hitTest(_ point:NSPoint)->NSView? {
        retiring ? nil:super.hitTest(point)
    }
}

@MainActor
func dismissGlass(_ view:NSView?,animated:Bool) {
    guard let view else{return}
    guard #available(macOS 26.0,*),let glass=view as? ToolGlass,animated,
          !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion,
          let layer=glass.layer,glass.window != nil else {
        view.removeFromSuperview();return
    }
    glass.retiring=true
    let now=layer.presentation() ?? layer
    let fade=CABasicAnimation(keyPath:"opacity")
    fade.fromValue=now.opacity;fade.toValue=0
    let shrink=CABasicAnimation(keyPath:"transform")
    shrink.fromValue=NSValue(caTransform3D:now.transform)
    shrink.toValue=NSValue(caTransform3D:CATransform3DScale(glass.departure,0.94,0.94,1))
    layer.removeAnimation(forKey:"luma.arrival")
    layer.removeAnimation(forKey:"luma.reveal")
    let exit=CAAnimationGroup()
    exit.duration=0.16;fade.duration=exit.duration;shrink.duration=exit.duration
    exit.animations=[fade,shrink]
    exit.timingFunction=CAMediaTimingFunction(controlPoints:0.35,0,0.6,1)
    exit.fillMode = .forwards;exit.isRemovedOnCompletion=false
    CATransaction.begin()
    CATransaction.setCompletionBlock{ [weak glass] in
        Task { @MainActor in glass?.removeFromSuperview() }
    }
    layer.add(exit,forKey:"luma.fold")
    CATransaction.commit()
}
