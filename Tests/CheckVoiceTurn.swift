import Foundation

@main struct CheckVoiceTurn {
    static func main() {
        var input = VoiceTurn()
        input.begin()
        input.started()
        precondition(input.recognize("物理", final: false) == .wait)
        precondition(input.recognize("", final: true) == .wait)
        precondition(input.release(cancel: false) == .edit("物理"))
        input.begin()
        input.started()
        precondition(input.recognize("明天下午两点", final: false) == .wait)
        precondition(input.release(cancel: false) == .wait)
        precondition(input.recognize("明天下午两点半", final: true) == .send("明天下午两点半"))
        precondition(input.timeout() == .wait)
        input.begin()
        input.started()
        precondition(input.recognize("取消", final: false) == .wait)
        precondition(input.release(cancel: true) == .cancel)
        precondition(input.recognize("已取消的语音", final: true) == .wait)
        input.begin()
        input.started()
        precondition(input.recognize("我还没说完", final: false) == .wait)
        precondition(input.release(cancel: false) == .wait)
        precondition(input.timeout() == .edit("我还没说完"))
        print("PASS partial, final once, cancelled late result and timeout draft")
    }
}
