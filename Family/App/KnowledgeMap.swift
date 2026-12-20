import SwiftUI

struct KnowledgeMap:View {
    @EnvironmentObject var f:Family
    @State private var subject=""
    @State private var filter:Int?
    struct Node:Identifiable {
        let subject,unit,title:String
        let topic:Topic?
        let status:Int
        let detail:String
        var id:String {topic?.id ?? [subject,unit,title].joined(separator:"\u{1f}")}
    }
    private let labels=["薄弱","待巩固","已掌握","待验证"]
    private let colors=[Color.red,Color.orange,Color.green,Color.blue]
    private let symbols=["exclamationmark","arrow.clockwise","checkmark","minus"]
    private func nodes()->[Node]{
        let grouped=Dictionary(grouping:f.reviewDrills,by:{$0.topic})
        let verified=Set(f.report.evidence.filter(\.verified).map{[$0.subject,$0.title]})
        let topics=f.topics
        let counts=Dictionary(grouping:topics,by:{[$0.subject,$0.title]}).mapValues(\.count)
        var history=[[String]:Lesson](),result=[Node]()
        for d in f.report.days.sorted(by:{$0.date<$1.date}){
            for l in d.lessons where l.first+l.retry+l.recovered>0{
                history[[l.subject,l.unit,l.title]]=l
            }
        }
        func node(_ s:String,_ u:String,_ t:String,_ topic:Topic?)->Node{
            let key=[s,u,t],l=history.removeValue(forKey:key)
            let scores=(grouped[topic?.id ?? ""] ?? []).map{f.progress.scores[$0.id]}
            let miss=scores.filter{$0 != true}.count
            let weak=miss>0 || (l?.retry ?? 0)>0 || ((l?.wrong ?? 0) > (l?.recovered ?? 0) && scores.isEmpty)
            let strong=verified.contains([s,t]) && (counts[[s,t]] ?? 1)==1
            let state=weak ? 0:strong ? 2:(l != nil || !scores.isEmpty ? 1:3)
            let detail=miss>0 ? "\(miss) 道错题待重练":state==2 ? "已通过跨日验证":l?.facts ?? (scores.isEmpty ? "还没有可核实的答题记录":"已重练，待新题验证")
            return Node(subject:s,unit:u,title:t,topic:topic,status:state,detail:detail)
        }
        for t in topics{result.append(node(t.subject,t.unit,t.title,t))}
        for l in Array(history.values).sorted(by:{$0.title<$1.title}){result.append(node(l.subject,l.unit,l.title,nil))}
        return result
    }
    var body:some View{
        let all=nodes(), subjects=Array(Set(all.map(\.subject))).sorted()
        let chosen=subjects.contains(subject) ? subject:subjects.first ?? ""
        let rows=all.filter{$0.subject==chosen}
        let visible=rows.filter{filter==nil || $0.status==filter}
        let groups=Dictionary(grouping:visible,by:\.unit)
        ScrollView{
            VStack(alignment:.leading,spacing:20){
                if rows.isEmpty{ContentUnavailableView("还没有知识点",systemImage:"books.vertical",description:Text("导入讲义或同步学习记录后，这里会按章节展开。"))}
                else{
                    Picker("学科",selection:Binding(get:{chosen},set:{subject=$0;filter=nil})){
                        ForEach(subjects,id:\.self){Text($0).tag($0)}
                    }.pickerStyle(.menu)
                    LazyVGrid(columns:[GridItem(.adaptive(minimum:128))],spacing:8){
                        ForEach(labels.indices,id:\.self){i in
                            Button{LumoTouch.emit(.select);filter=filter==i ? nil:i}label:{
                                HStack{
                                    Image(systemName:symbols[i]).foregroundStyle(colors[i])
                                    Text(labels[i]);Spacer();Text("\(rows.filter{$0.status==i}.count)").monospacedDigit()
                                }.font(.subheadline).padding(12).background(filter==i ? colors[i].opacity(0.14):Color(uiColor:.secondarySystemBackground),in:RoundedRectangle(cornerRadius:15))
                            }.buttonStyle(.plain).accessibilityAddTraits(filter==i ? .isSelected:[])
                        }
                    }
                    if visible.isEmpty{Button("没有匹配结果，查看全部"){filter=nil}}
                    ForEach(groups.keys.sorted(),id:\.self){unit in
                        VStack(alignment:.leading,spacing:0){
                            Text(unit).font(.headline).padding(.bottom,8)
                            ForEach(groups[unit] ?? []){n in
                                Button{if let t=n.topic{f.assistantSheet=nil;f.read(t)}}label:{
                                    HStack(spacing:12){
                                        Image(systemName:symbols[n.status]).font(.caption.bold()).foregroundStyle(.white)
                                          .frame(width:24,height:24).background(colors[n.status],in:Circle())
                                        VStack(alignment:.leading,spacing:4){
                                            Text(n.title).font(.body.weight(.medium))
                                            Text(labels[n.status]+" · "+n.detail).font(.caption).foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        if n.topic != nil{Image(systemName:"chevron.right").foregroundStyle(.secondary)}
                                    }.padding(.vertical,12).contentShape(Rectangle())
                                }.buttonStyle(.plain).disabled(n.topic==nil)
                            }
                        }
                    }
                    Text("按最近作答和同步的验证记录判断。读完讲义不等于掌握。").font(.footnote).foregroundStyle(.secondary)
                }
            }.padding(20)
        }
    }
}
