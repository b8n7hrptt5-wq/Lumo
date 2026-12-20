import SwiftUI
import WebKit
enum Looks {
    static let basics=["日常","纸船船长","蓝莓画家","新芽"]
    static let rewards=["星星邮差","小熊饼干","月光水手","青蛙雨帽","橘子汽水","雪夜围巾","薄荷耳机","小狐狸","远山探险","草莓蛋糕","云朵飞行家","鲸鱼观察员","向日葵","星球漫游","蜂蜜罐","竹林熊猫","魔术时刻","珊瑚潜水","龙舟小将","极光王冠"]
}
extension Family {
    var available:[String]{Looks.basics+Looks.rewards.filter{student?.unlocked.contains($0)==true}}
    var wearing:String{available.contains(outfit) ? outfit:"日常"}
}
struct Closet:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @Environment(\.accessibilityReduceMotion) var reduce
    @State private var choice=""
    @State private var all=true
    @State private var saved=false
    #if DEBUG && targetEnvironment(simulator)
    @State private var preview=CommandLine.arguments.contains("-pose-preview") && CommandLine.arguments.contains("-preview")
    #else
    @State private var preview=false
    #endif
    var body:some View{
        let look=choice.isEmpty ? f.wearing:choice
        let unlocked=f.available.contains(look)
        let streak=f.student?.streak ?? 0
        NavigationStack{
            VStack(spacing:10){
                Buddy(tryOn:look).frame(maxWidth:.infinity,maxHeight:176).frame(minHeight:86)
                    .id(look).transition(.opacity.combined(with:.scale(scale:0.96)))
                HStack{
                    Text(look).font(.title3.weight(.semibold))
                    if !unlocked{Text("试穿中").foregroundStyle(Color.muted).font(.footnote)}
                }
                Text(f.available.count==24 ? "已收集全部装扮":f.student==nil ? "连接自用课程库，按连续完成天数解锁新装扮":"已连续完成 \(streak) 天，再完成 \(3-streak%3) 天可获得下一套").font(.footnote).foregroundStyle(Color.muted).multilineTextAlignment(.center)
                Picker("衣橱",selection:$all){
                    Text("全部 24").tag(true);Text("可穿 \(f.available.count)").tag(false)
                }.pickerStyle(.segmented).onChange(of:all){_,v in if !v && !unlocked{choice=f.wearing}}
                ScrollView{
                    LazyVGrid(columns:[GridItem(.adaptive(minimum:96),spacing:9)],spacing:10){
                        ForEach(all ? Looks.basics+Looks.rewards:f.available,id:\.self){name in
                            Button{withAnimation(reduce ? nil:.easeOut(duration:0.17)){choice=name;saved=false}}label:{
                                VStack(spacing:4){
                                    Buddy(tryOn:name).frame(height:78).allowsHitTesting(false)
                                    Text(name).font(.caption.weight(.medium))
                                }.frame(maxWidth:.infinity).padding(.vertical,8)
                                .background(.white,in:RoundedRectangle(cornerRadius:17))
                                .overlay(RoundedRectangle(cornerRadius:17).stroke(look==name ? Color.luma:Color.clear,lineWidth:1.6))
                                .overlay(alignment:.topTrailing){
                                    if !f.available.contains(name) {Image(systemName:"lock").font(.caption2).foregroundStyle(Color.muted).padding(7)}
                                    else if name==f.wearing{Image(systemName:"checkmark.circle.fill").foregroundStyle(Color.luma).font(.footnote).padding(6)}
                                }
                            }.buttonStyle(.plain).accessibilityLabel(name+(f.available.contains(name) ? "，可穿":"，未解锁，可试穿"))
                        }
                    }.padding(2)
                }.frame(minHeight:100)
                Button{
                    if unlocked{f.outfit=look;saved=true}
                }label:{
                    Text(!unlocked ? "解锁后可佩戴":look==f.wearing ? (saved ? "已佩戴":"正在佩戴"):"穿上这套")
                        .font(.headline).frame(maxWidth:.infinity,minHeight:44)
                }.foregroundStyle(!unlocked || look==f.wearing ? Color.ink:Color.white).buttonStyle(.borderedProminent).buttonBorderShape(.capsule).disabled(!unlocked || look==f.wearing)
            }.padding(.horizontal,18).padding(.bottom,6).foregroundStyle(Color.ink)
            .background{Sky()}.navigationTitle("Lumo 的衣橱").navigationBarTitleDisplayMode(.inline)
            .toolbar{
                ToolbarItem(placement:.topBarLeading){
                    Button("动作与表情"){preview=true}
                }
                ToolbarItem(placement:.confirmationAction){Button("完成"){dismiss()}}
            }
            .navigationDestination(isPresented:$preview){
                Group{
                    if let page=Bundle.main.url(forResource:"Portraits",withExtension:"html"){
                        PortraitPreview(page:page,look:look).id(look)
                    }else{
                        ContentUnavailableView("动作库未加载",systemImage:"person.crop.circle.badge.exclamationmark")
                    }
                }
                .navigationTitle("动作与表情").navigationBarTitleDisplayMode(.inline)
            }
        }.presentationDetents([.large])
    }
}

private struct PortraitPreview:UIViewRepresentable {
    let page:URL
    let look:String
    func makeUIView(context:Context) -> WKWebView {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        // Keep the native wardrobe artwork, including trial outfits. It belongs
        // to the moving SVG, so changing the expression never drops the hat.
        if look != "日常" {
            let renderer=ImageRenderer(content:Headwear(name:look).frame(width:180,height:152))
            renderer.scale=3
            if let image=renderer.uiImage?.pngData() {
                let source="""
                const accessory=document.querySelector('.portraitShow .bear .accessory');
                if(accessory){
                    const layer=document.createElementNS('http://www.w3.org/2000/svg','image');
                    layer.setAttribute('href','data:image/png;base64,\(image.base64EncodedString())');
                    layer.setAttribute('x','-248');layer.setAttribute('y','-202');
                    layer.setAttribute('width','496');layer.setAttribute('height','458');
                    layer.setAttribute('preserveAspectRatio','none');
                    accessory.replaceChildren(layer);
                }
                """
                config.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
            }
        }
        let view=WKWebView(frame:.zero,configuration:config)
        view.loadFileURL(page,allowingReadAccessTo:page)
        return view
    }
    func updateUIView(_ view:WKWebView,context:Context) {}
    static func dismantleUIView(_ view:WKWebView,coordinator:Void) {
        view.stopLoading()
    }
}
