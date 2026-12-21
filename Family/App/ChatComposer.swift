import SwiftUI

struct ChatComposer: View {
    @EnvironmentObject var f: Family
    @ObservedObject var voice: QuestionVoice
    @FocusState.Binding var focused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var phase
    @State private var input = ""
    @State private var cloudScan=false
    @State private var camera = false
    @State private var voiceMode = false
    @State private var discard = false

    private var busy: Bool { voice.phase != .idle }
    private var holding: Bool { busy && voice.phase != .finishing }
    private var canSend: Bool {
        !f.waiting && !busy && input.count <= 600 && !input.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }
    private var prompt: String {
        if discard && holding { return "松开取消" }
        switch voice.phase {
        case .idle: return f.waiting ? "等待回复…" : "按住说话"
        case .preparing: return "正在打开麦克风…"
        case .listening: return "松开发送 · 上滑取消"
        case .ready: return "松开发送"
        case .finishing: return "正在识别…"
        }
    }
    private func start(){
        guard !busy, !f.waiting, phase == .active else { return }
        focused = false
        voiceMode = true
        discard = false
        voice.listen(hints:f.voiceHints) { text, complete in
            guard phase == .active, f.tab == 2 else { return }
            if complete && !f.waiting {
                f.send(text,spoken:true)
            } else {
                input += (input.isEmpty ? "" : "\n") + text
                voiceMode = false
                voice.notice = "请核对识别结果，再点发送。"
            }
        }
    }
    private func finish(_ cancel: Bool){
        guard holding else { return }
        discard = false
        voice.release(cancel:cancel || phase != .active || f.tab != 2)
    }
    private func reset(){
        voice.stop()
        input = ""
        discard = false
        focused = false
        voiceMode = false
    }
    private var field: some View {
        ZStack {
            TextField("和 Lumo 聊聊",text:$input,axis:.vertical)
                .focused($focused).lineLimit(1...4)
                .frame(maxWidth:.infinity,minHeight:46,maxHeight:voiceMode ? 46:nil)
                .opacity(voiceMode ? 0:1).allowsHitTesting(!voiceMode).accessibilityHidden(voiceMode)
            if voiceMode {
                HStack(spacing:7){
                    Image(systemName:discard && holding ? "xmark" : "waveform")
                        .symbolEffect(.variableColor.iterative,isActive:!reduced && voice.phase == .listening)
                    Text(LocalizedStringKey(prompt)).font(.subheadline.weight(.medium)).minimumScaleFactor(0.8)
                }
                .frame(maxWidth:.infinity,minHeight:46)
                .foregroundStyle(holding ? Color.white:Color.luma)
                .background(holding ? (discard ? Color.red:Color.luma):Color.luma.opacity(0.10),in:Capsule())
                .accessibilityElement(children:.ignore).accessibilityLabel(LocalizedStringKey(holding ? "结束并发送":"语音输入，点两下开始说话"))
                .accessibilityAddTraits(.isButton)
                .accessibilityAction{if holding{finish(false)}else{start()}}
                .accessibilityAction(named:"取消录音"){finish(true)}
            }
            // Keep the recognizer mounted when a hold transforms the field.
            HoldSurface(voiceMode:voiceMode, tap:{if !voiceMode{focused=true}},
                        begin:start, moved:{discard=$0}, end:finish)
                .frame(maxWidth:.infinity).frame(height:46)
                .allowsHitTesting(voiceMode || (input.isEmpty && !focused))
                .accessibilityHidden(true)
        }
    }
    var body: some View {
        VStack(spacing:6){
            if input.count > 600 {
                Text("问题超过 600 字，请删减后再发。").font(.footnote).foregroundStyle(Color.red)
            } else if !voice.notice.isEmpty {
                Text(ui(voice.notice)).font(.footnote).foregroundStyle(Color.muted)
            }
            HStack(spacing:5){
                Menu{
                    if !f.discussing{Button("拍题识别文字",systemImage:"camera"){voice.stop();focused=false;camera=true}}
                    Button("识图与听写",systemImage:"text.viewfinder"){voice.stop();focused=false;cloudScan=true}
                    Button("模型与声音",systemImage:"waveform"){focused=false;f.assistantSheet = .models}
                }label:{CircleIcon(name:"plus")}.disabled(busy).accessibilityLabel("更多工具")
                field
                Button{
                    voice.stop()
                    voiceMode.toggle()
                    focused = !voiceMode
                    if voiceMode { voice.prepareVoice() }
                } label:{
                    CircleIcon(name:voiceMode ? "keyboard":"waveform")
                }.disabled(busy).accessibilityLabel(LocalizedStringKey(voiceMode ? "切换打字":"切换到按住说话"))
                if f.waiting{
                    Button{f.stopReply();LumoTouch.emit(.select)}label:{
                        Image(systemName:"stop.fill").frame(width:44,height:44).foregroundStyle(.white).background(Color.luma,in:Circle())
                    }.accessibilityLabel("停止回答")
                }else if !voiceMode && !input.isEmpty {
                    Button{voice.stop();f.send(input);input=""}label:{
                        Image(systemName:"arrow.up").font(.headline).foregroundStyle(.white)
                            .frame(width:44,height:44).background(Color.luma,in:Circle())
                    }.disabled(!canSend).opacity(canSend ? 1:0.45).accessibilityLabel("发送")
                }
            }
            .padding(5).background(.regularMaterial,in:RoundedRectangle(cornerRadius:28))
            .overlay(RoundedRectangle(cornerRadius:28).stroke(.secondary.opacity(0.16)).allowsHitTesting(false))
            .animation(reduced ? nil:.easeOut(duration:0.15),value:voiceMode)
            .animation(reduced ? nil:.easeOut(duration:0.12),value:discard)
            .onChange(of:voice.phase == .listening){if voice.phase == .listening{LumoTouch.emit(.send)}}
            .onChange(of:discard){LumoTouch.emit(.select)}
        }
        .padding(.horizontal,13).buttonStyle(.plain).foregroundStyle(.primary)
        .simultaneousGesture(DragGesture(minimumDistance:12,coordinateSpace:.global).onChanged{v in
            if focused && v.translation.height > 16 && v.translation.height > abs(v.translation.width){focused=false}
        },including:focused ? .all:.subviews)
        .onDisappear{voice.stop();focused=false}
        .onChange(of:phase){_,v in if v != .active{voice.stop()}}
        .sheet(isPresented:$cloudScan){
            NavigationStack{SiliconInput{result in
                input += (input.isEmpty ? "":"\n")+result;voiceMode=false;cloudScan=false
            }}
        }
        .fullScreenCover(isPresented:$camera){
            PhotoQuestion{result in
                guard !f.discussing else{return}
                if result.isEmpty{voice.notice="没识别到题目，请再拍一次。"}
                else{voiceMode=false;input+=result;voice.notice="请核对公式、上下标和图表，照片不会发送。"}
            }
        }
        .onChange(of:f.selected){_,_ in reset()}
        .onChange(of:f.link?.token){_,_ in reset()}
        .onChange(of:f.context?.id){_,_ in reset()}
        .onChange(of:f.discussing){_,_ in reset()}
        #if DEBUG
        .onAppear{
            let args=CommandLine.arguments
            guard args.contains("-preview") else{return}
            if args.contains("-voice"){voiceMode=true}
            if args.contains("-typing"){focused=true}
        }
        #endif
    }
}

private struct HoldSurface: UIViewRepresentable {
    let voiceMode: Bool
    let tap: () -> Void
    let begin: () -> Void
    let moved: (Bool) -> Void
    let end: (Bool) -> Void

    func makeCoordinator() -> Handler { Handler(self) }
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        let handler = context.coordinator
        let tap = UITapGestureRecognizer(target:handler,action:#selector(Handler.tapped))
        tap.require(toFail:handler.press)
        view.addGestureRecognizer(handler.press)
        view.addGestureRecognizer(tap)
        return view
    }
    func updateUIView(_ view: UIView, context: Context){
        let handler = context.coordinator
        handler.surface = self
        if handler.press.state == .possible {handler.updateDelay()}
    }
    @MainActor final class Handler:NSObject {
        var surface: HoldSurface
        private var origin: CGFloat = 0
        lazy var press = UILongPressGestureRecognizer(target:self,action:#selector(handle(_:)))
        init(_ surface: HoldSurface) {
            self.surface = surface
            super.init()
            press.allowableMovement = 20
        }
        func updateDelay(){press.minimumPressDuration = surface.voiceMode ? 0.12:0.32}
        @objc func tapped(){surface.tap()}
        @objc func handle(_ gesture:UILongPressGestureRecognizer){
            let y=gesture.location(in:nil).y
            switch gesture.state {
            case .began: origin=y;surface.begin()
            case .changed: surface.moved(y < origin-48)
            case .ended: surface.end(y < origin-48);updateDelay()
            case .cancelled,.failed: surface.end(true);updateDelay()
            default: break
            }
        }
    }
}
