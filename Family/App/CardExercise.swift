import SwiftUI

struct CardExercise:View {
    let card:RecallCard
    let shown:Bool
    let reveal:()->Void
    private var mode:RecallCard.Mode{card.kind}
    @State private var input=""
    @State private var selected=[String]()
    @State private var mix:[String]
    @FocusState private var focused:Bool
    @Environment(\.accessibilityReduceMotion) private var reduce
    init(card:RecallCard,shown:Bool,reveal:@escaping()->Void){
        self.card=card;self.shown=shown;self.reveal=reveal
        let correct=card.parts ?? []
        var pieces=correct.shuffled()
        if pieces==correct && pieces.count>1{pieces.swapAt(0,1)}
        _mix=State(initialValue:pieces)
    }
    private var typing:Bool{mode == .typing || mode == .cloze || mode == .reverse}
    private var entered:Bool{mode == .order ? !selected.isEmpty : !input.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty}
    private var match:Bool{mode == .order ? selected==card.parts : card.matches(input)}
    private func check(){focused=false;reveal()}
    @ViewBuilder private var order:some View{
        Text("按顺序点选，再点一次可撤下").font(.footnote).foregroundStyle(.secondary)
        ForEach(selected+mix.filter{!selected.contains($0)},id:\.self){piece in
            let index=selected.firstIndex(of:piece)
            Button{
                withAnimation(reduce ? nil:.easeInOut(duration:0.16)){
                    if let index{selected.remove(at:index)}else{selected.append(piece)}
                }
            }label:{
                HStack{
                    if let index{Text(String(index+1)).monospacedDigit().bold().frame(width:24)}
                    else{Image(systemName:"circle").frame(width:24)}
                    Text(piece).multilineTextAlignment(.leading)
                    Spacer()
                }.padding(12).foregroundStyle(index==nil ? Color.ink:.luma)
                    .background(Color.luma.opacity(index==nil ? 0.045:0.12),in:RoundedRectangle(cornerRadius:15))
            }.buttonStyle(.plain)
        }
    }
    var body:some View{
        VStack(alignment:.leading,spacing:16){
            Text(mode == .cloze ? (card.clozeFront ?? card.front):card.front)
                .font(.title2.weight(.medium)).lineSpacing(6).fixedSize(horizontal:false,vertical:true)
            if card.kind == .image{MaskedPhoto(card:card,shown:shown)}
            if shown{
                if entered{
                    Label(match ? "和参考答案一致":"对照看看",systemImage:match ? "checkmark.circle.fill":"text.alignleft")
                        .font(.subheadline.weight(.medium)).foregroundStyle(match ? .green:Color.muted)
                    if !match{Text(mode == .order ? selected.joined(separator:" → "):input).foregroundStyle(.secondary)}
                }
                Text(card.back).font(.title3).lineSpacing(6).textSelection(.enabled)
                    .padding(16).frame(maxWidth:.infinity,alignment:.leading)
                    .background(Color.luma.opacity(0.07),in:RoundedRectangle(cornerRadius:18))
            }else{
                if mode == .order{order}
                if typing{
                    TextField("写下答案",text:$input,axis:.vertical).lineLimit(1...4)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().focused($focused)
                        .padding(14).background(Color.luma.opacity(0.06),in:RoundedRectangle(cornerRadius:15))
                }
                Button(action:check){
                    Text(entered ? "对答案":"显示答案").frame(maxWidth:.infinity,minHeight:38)
                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
            }
        }
    }
}

struct MaskedPhoto:View{
    let card:RecallCard
    let shown:Bool
    @State private var photo:UIImage?
    var body:some View{
        VStack{
            if let photo{MaskCanvas(photo:photo,mask:card.mask,shown:shown)}
            else{Text("未能读取本机图片").font(.footnote)}
        }.task(id:card.id){
            if let data=LocalPocket.load(Data.self,"mask-"+card.id.uuidString){photo=UIImage(data:data)}
        }
    }
}
struct MaskCanvas:View{
    let photo:UIImage
    let mask:RecallCard.Mask?
    let shown:Bool
    var body:some View{
        Image(uiImage:photo).resizable().scaledToFit().overlay{
            GeometryReader{geo in
                if let m=mask{
                    Rectangle().fill(shown ? Color.clear:Color.luma)
                        .overlay(Rectangle().strokeBorder(Color.luma,lineWidth:2))
                        .frame(width:m.w*geo.size.width,height:m.h*geo.size.height)
                        .position(x:(m.x+m.w/2)*geo.size.width,y:(m.y+m.h/2)*geo.size.height)
                }
            }
        }.accessibilityLabel(shown ? "已揭开图片":"图片遮挡")
    }
}

struct MaskEditor:View{
    @EnvironmentObject private var f:Family
    @Environment(\.dismiss) private var dismiss
    @State private var topic=""
    @State private var data:Data?
    @State private var mask:RecallCard.Mask?
    @State private var answer=""
    @State private var error=""
    @FocusState private var focus:Bool
    private var ready:Bool{data != nil && (mask?.w ?? 0)>0.025 && (mask?.h ?? 0)>0.018 && !answer.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && f.topics.contains{$0.id==topic}}
    private func save(){
        guard ready,let data else{return}
        let c=RecallCard(topic:topic,front:ui("遮住的地方是什么？"),back:answer,quote:"",mode:.image,mask:mask)
        let key="mask-"+c.id.uuidString
        do{
            if !f.demo{try LocalPocket.store(data,key)}else{error="示例模式不能保存图片";return}
            if f.changeBook({$0.cards.append(c)}){dismiss()}
            else{try? LocalPocket.clear(key);error="无法保存图片"}
        }catch{self.error="无法保存图片"}
    }
    var body:some View{
        NavigationStack{
            ScrollView{
                VStack(alignment:.leading,spacing:18){
                    Picker("选择小节",selection:$topic){
                        ForEach(f.topics){t in Text(t.subject+" · "+t.unit+" · "+t.title).tag(t.id)}
                    }.pickerStyle(.menu)
                    PhotoActions{p in focus=false;data=AnswerPhoto.jpeg(p,maxSide:1500);mask=nil}
                    if let data,let image=UIImage(data:data){
                        Text("在图上拖出遮挡区域，重画可替换").font(.subheadline)
                        MaskCanvas(photo:image,mask:mask,shown:false).overlay{
                            GeometryReader{g in
                                Color.clear.contentShape(Rectangle()).gesture(DragGesture(minimumDistance:1).onChanged{v in
                                    let size=g.size
                                    guard size.width>0,size.height>0 else{return}
                                    let a=v.startLocation,b=v.location
                                    let r=CGRect(x:min(a.x,b.x),y:min(a.y,b.y),width:abs(a.x-b.x),height:abs(a.y-b.y)).intersection(CGRect(origin:.zero,size:size))
                                    guard !r.isNull else{return}
                                    mask = .init(x:r.minX/size.width,y:r.minY/size.height,w:r.width/size.width,h:r.height/size.height)
                                })
                            }
                        }
                        TextField("遮挡处的答案",text:$answer).textFieldStyle(.roundedBorder).focused($focus).submitLabel(.done)
                    }
                    Text("图片只保存在本机，不会发给 AI。").font(.footnote).foregroundStyle(.secondary)
                    if !error.isEmpty{Text(ui(error)).foregroundStyle(.red)}
                }.padding(20)
            }.scrollDismissesKeyboard(.interactively)
            .navigationTitle("图片遮挡").navigationBarTitleDisplayMode(.inline)
            .onAppear{if topic.isEmpty{topic=f.topics.first?.id ?? ""}}
            .toolbar{
                ToolbarItem(placement:.cancellationAction){Button("取消"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("保存"){save()}.disabled(!ready)}
            }
        }
    }
}
