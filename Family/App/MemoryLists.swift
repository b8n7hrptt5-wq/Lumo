import SwiftUI


struct MemoryLists:View {
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) private var dismiss
    @State private var saved=[MemoryList]()
    @State private var selected=Set<String>()
    @State private var query=""
    @State private var models=true
    @State private var name=""
    @State private var editing=false
    @State private var path=[UUID]()
    @State private var error=false
    @State private var removal:UUID?
    private var storage:String{"recitation-"+f.workspaceID+".json"}
    private var visible:[Topic] {f.topics.filter{query.isEmpty || ($0.subject+$0.unit+$0.title).localizedCaseInsensitiveContains(query)}}
    private func store(_ data:[MemoryList])->Bool {
        do {try LocalPocket.store(data,storage);saved=data;return true}
        catch {self.error=true;return false}
    }
    @State private var consent=false
    @State private var settings=false
    @State private var failure:String?
    @State private var running:Task<Void,Never>?
    @State private var status=""
    @State private var completed=0
    @State private var total=0
    @State private var batch=Recitation.Batch()
    @State private var requestOwner=""
    @State private var retry=false
    @State private var plan=[Recitation.Chunk]()
    @State private var requestModel=""
    @State private var search=false
    @State private var draft:Recitation.Draft?
    @State private var requestSearch=false
    @State private var discard=false
    private var draftFile:String{"recite-draft-"+f.workspaceID+".json"}
    private func resume(_ d:Recitation.Draft){
        selected=Set(d.selection).intersection(f.topics.map(\.id))
        name=d.name;models=d.models;search=d.search;requestSearch=d.search
        requestOwner=f.workspaceID;requestModel=d.model
        batch=Recitation.Batch()
        if let parts=try? f.topics.filter({selected.contains($0.id)}).flatMap({try Recitation.chunks($0)}) {
            plan=parts;batch.restore(d,plan:parts)
            completed=batch.count(parts);total=parts.count
        }
        editing=true
        if selected.count != d.selection.count {failure="部分小节已不在这个课程库，请确认选节。"}
    }
    private func confirmGeneration(){
        retry=false
        guard f.cloud else{settings=true;return}
        if let draft, draft.model != f.model || draft.search != search || Set(draft.selection) != selected {
            replaceDraft=true
            return
        }
        preparePlan()
    }
    @State private var replaceDraft=false
    private func preparePlan(){
        do{
            plan=try f.topics.filter{selected.contains($0.id)}.flatMap{try Recitation.chunks($0)}
            guard !plan.isEmpty else{return}
            if requestModel != f.model || requestOwner != f.workspaceID || search != requestSearch {
                batch=Recitation.Batch()
                if let draft,draft.model==f.model,draft.search==search{batch.restore(draft,plan:plan)}
            }
            requestOwner=f.workspaceID;requestSearch=search
            requestModel=f.model
            total=plan.count
            completed=batch.count(plan)
            consent=true
        }catch{failure=error.localizedDescription}
    }
    private func stop(){
        running?.cancel();running=nil;status=""
    }
    private func generate(){
        let items=f.topics.filter{selected.contains($0.id)}
        let owner=requestOwner, model=requestModel
        let current=batch, parts=plan
        let names=Dictionary(items.map{($0.id,$0.title)},uniquingKeysWith:{a,_ in a})
        func check()throws{
            try Task.checkCancellation()
            guard f.cloud, owner==f.workspaceID,model==f.model else{throw Recitation.Issue.stale}
        }
        running=Task{ @MainActor in
            defer{if !Task.isCancelled{running=nil;status=""}}
            do{
                try check()
                guard try items.flatMap({try Recitation.chunks($0)})==parts else{throw Recitation.Issue.stale}
                var hints=[String:String]()
                @MainActor func saveProgress()throws{
                    try check()
                    let data=current.draft(parts,name:name,model:model,models:models,search:requestSearch)
                    try LocalPocket.store(data,draftFile)
                    draft=data
                }
                try saveProgress()
                try await current.run(parts){part,issue,first in
                    try check()
                    let heading=names[part.id] ?? part.title
                    if requestSearch && hints[part.id]==nil {
                        status="查找相关概念 · "+heading
                        let result=(try? await Transport.searchHints(heading)) ?? ""
                        try check()
                        hints[part.id]=result
                        if result.isEmpty {current.misses.insert(part.id)}
                        else{current.misses.remove(part.id)}
                    }
                    status=(first != nil ? "查漏补写 · ":issue == nil ? "编写 · ":"修正 · ")+heading
                    let messages=Recitation.messages(part,repair:issue,review:first,lookup:hints[part.id] ?? "")
                    let reply=try await Transport.completion(messages,model,reciting:true)
                    try check()
                    return reply
                } progress:{_,count in
                    completed=count
                    try saveProgress()
                }
                try check()
                guard items==f.topics.filter({selected.contains($0.id)}) else{throw Recitation.Issue.stale}
                let pending=parts.enumerated().compactMap{ index,part -> String? in
                    guard let issue=current.issues[part] else{return nil}
                    return "第 \(index+1) 段《\(names[part.id] ?? part.title)》\n"+issue.localizedDescription
                }
                if !pending.isEmpty{
                    retry=true
                    failure="已整理 \(completed)/\(total) 段。草稿已保存，还剩 \(pending.count) 段可以继续。\n\n"+pending.prefix(2).joined(separator:"\n\n")
                    return
                }
                var new=MemoryList(items,title:name,models:models)
                new.text=try items.map{item in
                    var seen=Set<String>()
                    let lines=parts.filter{$0.id==item.id}.flatMap{current.verified[$0] ?? []}.filter{seen.insert($0.statement).inserted}
                    guard !lines.isEmpty else{throw Recitation.Issue.invalid}
                    return ReciteChapter(id:item.id,lines:lines)
                }
                new.offline=new.chapters(items)
                new.text=nil
                new.searchMisses=current.misses.intersection(selected).count
                guard store([new]+saved) else{return}
                do{try LocalPocket.clear(draftFile);draft=nil}catch{self.error=true}
                batch=Recitation.Batch();plan=[];query="";name="";selected=[];editing=false;path=[new.id]
            }catch{
                guard !Task.isCancelled else{return}
                if let fileError=error as? CocoaError,fileError.code.rawValue>=512 && fileError.code.rawValue<=1023 {self.error=true;return}
                retry = !(error is Recitation.Issue)
                let reason:String
                if error is Recitation.Issue {reason=error.localizedDescription}
                else if (error as? URLError)?.code == .notConnectedToInternet {reason="网络断开了，联网后可以继续。"}
                else {reason="暂时连不上 DeepSeek，请检查网络、密钥和额度。"}
                failure=reason+" 已完成 \(completed)/\(total) 段。下次从未完成的部分继续。"
            }
        }
    }

    var body:some View{
        NavigationStack(path:$path){
            Group{
                if editing {picker} else {overview}
            }
            .navigationTitle(editing ? "选择讲义":"背诵讲义")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction){
                    Button(editing ? "取消":"完成"){stop();if (!saved.isEmpty || draft != nil) && editing{editing=false;selected=[];name="";query=""}else{dismiss()}}
                }
                if !editing && draft==nil{ToolbarItem(placement:.primaryAction){Button("新建",systemImage:"plus"){editing=true}}}
            }
            .navigationDestination(for:UUID.self){id in
                if let savedList=saved.first(where:{$0.id==id}){
                    StudyBook(list:savedList,source:f.topics)
                }
            }
        }
        .onAppear{
            saved=LocalPocket.load([MemoryList].self,storage) ?? []
            draft=LocalPocket.load(Recitation.Draft.self,draftFile)
            editing=saved.isEmpty && draft==nil
        }
        .confirmationDialog("删除未完成的草稿？已生成的讲义不会受影响。",isPresented:$discard,titleVisibility:.visible){
            Button("删除草稿",role:.destructive){
                do{try LocalPocket.clear(draftFile);draft=nil;batch=Recitation.Batch();selected=[];name="";editing=saved.isEmpty}
                catch{self.error=true}
            }
        }
        .onDisappear{stop()}
        .sheet(isPresented:$settings){Settings(open:{}).environmentObject(f)}
        .alert("更改草稿范围？",isPresented:$replaceDraft){
            Button("继续"){preparePlan()}
            Button("取消",role:.cancel){}
        }message:{Text("开始编写后只保留本次选中的小节。更换模型或检索方式会重新编写。")}
        .confirmationDialog("让 DeepSeek 按学科编写背诵讲义？",isPresented:$consent,titleVisibility:.visible){
            Button("开始生成"){generate()}
            Button("取消",role:.cancel){}
        }message:{Text("发送所选标题、正文和表格到 DeepSeek。每段编写、查漏各一次，必要时再修正一次。按用量计费，本次最多 \(batch.remaining(plan)) 次。"+(requestSearch ? "另将小节标题发给中文维基百科检索，摘要交给 DeepSeek 辅助查漏。":""))}
        .alert(retry && draft != nil ? "已保存进度":"请检查所选讲义",isPresented:Binding(get:{failure != nil},set:{if !$0{failure=nil}})){
            if retry{Button("继续编写"){failure=nil;confirmGeneration()}}
            Button(retry ? "稍后继续":"好",role:.cancel){failure=nil}
        }message:{Text(failure ?? "")}
        .alert("保存失败，原清单未改变。",isPresented:$error){Button("好"){}}
    }
    var overview:some View {
        List{
            if let draft {
                Section("草稿"){
                    Button{resume(draft)}label:{
                        VStack(alignment:.leading,spacing:5){
                            Text(draft.name.isEmpty ? "继续编写背诵讲义":draft.name)
                            Text("已完成 \(draft.completed.count) 段，另有 \(draft.provisional.count) 段待查漏").font(.caption).foregroundStyle(.secondary)
                        }
                    }.swipeActions{Button("删除",role:.destructive){discard=true}}
                }
            }
            ForEach(saved){item in
                Group{if item.text==nil && item.offline==nil{
                    Button{selected=Set(item.topics).intersection(f.topics.map(\.id));name=item.title;models=item.models ?? true;editing=true}label:{
                        VStack(alignment:.leading){Text(item.title);Text("旧版选节记录 · 按新模板编写").font(.caption)}
                    }.disabled(draft != nil)
                }else{
                NavigationLink(value:item.id){
                    VStack(alignment:.leading,spacing:6){
                        Text(item.title).font(.headline)
                        Text("\(item.topics.count) 节 · 连续阅读 · A4 PDF").font(.subheadline).foregroundStyle(.secondary)
                    }.padding(.vertical,6)
                }
                }
                }.swipeActions{Button("删除",role:.destructive){removal=item.id}}
            }
            if draft==nil{Button("新建背诵讲义"){editing=true}}
        }
        .confirmationDialog("删除这份讲义？讲义和笔记会保留。",isPresented:Binding(get:{removal != nil},set:{if !$0{removal=nil}}),titleVisibility:.visible){
            Button("删除背诵讲义",role:.destructive){_ = store(saved.filter{$0.id != removal})}
        }
    }
    var picker:some View {
        let rows=visible
        let all = !rows.isEmpty && rows.allSatisfy{selected.contains($0.id)}
        return List{
            Section{
                TextField("讲义标题（选填）",text:$name).onChange(of:name){_,v in name=String(v.prefix(60))}
                Button(all ? "取消选中当前结果":"全选当前结果"){
                    let ids=rows.map(\.id)
                    if all{selected.subtract(ids)}else{selected.formUnion(ids)}
                }.disabled(rows.isEmpty)
                if f.topics.contains(where: {selected.contains($0.id) && $0.hasExperiment}){
                    Toggle("保留互动模型",isOn:$models)
                }
                Toggle("联网查找相关概念",isOn:$search)
            }footer:{Text(search ? "仅用小节标题查询中文维基百科。查不到时，仍按所选讲义编写。":"DeepSeek 联网编写并检查遗漏。保存后可以离线阅读、遮词和导出 A4 讲义。")}
            Section{
                ForEach(rows){t in
                    Button{
                        if !selected.insert(t.id).inserted{selected.remove(t.id)}
                    }label:{
                        HStack(spacing:12){
                            Image(systemName:selected.contains(t.id) ? "checkmark.circle.fill":"circle")
                                .foregroundStyle(selected.contains(t.id) ? Color.luma:Color.secondary).font(.title3)
                            VStack(alignment:.leading,spacing:4){
                                Text(t.subject+" · "+t.unit).font(.caption).foregroundStyle(.secondary)
                                Text(t.title).foregroundStyle(.primary)
                            }
                        }.padding(.vertical,5)
                    }.buttonStyle(.plain).accessibilityValue(selected.contains(t.id) ? "已选":"未选")
                }
                if rows.isEmpty{Text("没有匹配的小节").foregroundStyle(.secondary)}
            }
        }.disabled(running != nil).searchable(text:$query,prompt:"搜索学科、单元或小节")
        .safeAreaInset(edge:.bottom){
            VStack(spacing:8){
                if running != nil {
                    HStack{Text(status).lineLimit(1);Spacer();Button("停止"){stop()}}
                    ProgressView(value:Double(completed),total:Double(max(total,1)))
                    Text("已完成 \(completed)/\(total) 段").font(.caption)
                }else{
                    Button{confirmGeneration()}label:{
                        Text(f.cloud ? "生成背诵讲义 · \(selected.count) 节":"设置 DeepSeek 后生成").frame(maxWidth:.infinity,minHeight:36)
                    }.buttonStyle(.borderedProminent).disabled(selected.isEmpty && f.cloud)
                }
            }.padding().background(.thinMaterial)
        }
    }
}
