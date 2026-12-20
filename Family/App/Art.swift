import SwiftUI
struct Sky:View{
    var body:some View{
        Color(uiColor:.systemGroupedBackground).ignoresSafeArea()
    }
}
struct QuickLink:View{
    let title:LocalizedStringKey
    let symbol:String
    var primary=false
    var body:some View{
        HStack(spacing:8){
            Image(systemName:symbol).foregroundStyle(primary ? .white:Color.luma)
            Text(title).multilineTextAlignment(.leading)
        }.font(.subheadline.weight(.medium)).foregroundStyle(primary ? .white:Color.ink)
            .padding(.horizontal,8).padding(.vertical,6).frame(maxWidth:.infinity,minHeight:54)
            .background(primary ? Color.luma:.white,in:RoundedRectangle(cornerRadius:20,style:.continuous))
            .contentShape(Rectangle())
    }
}

struct Buddy:View{
    @EnvironmentObject private var family:Family
    @Environment(\.accessibilityReduceMotion) var reduced
    var reading=true
    var report=false
    @Environment(\.scenePhase) private var phase
    @State private var nod=false
    @State private var tilt=0.0
    @State private var lift=0.0
    @State private var reaction=0
    var tryOn:String?
    var listening=false
    var composing=false
    private var cue:String{"\(phase == .active)-\(reduced)-\(reaction)-\(listening)-\(family.waiting)-\(composing)"}
    var body:some View{
        CompanionDrawing(outfit:tryOn ?? family.wearing,reading:reading,report:report,nod:nod,
                         gaze:tilt * 0.83,attention:listening ? 1:(composing ? -1:-lift/8),microphone:listening)
            .rotationEffect(.degrees(tilt),anchor:.bottom).offset(y:lift)
            .contentShape(Rectangle())
            .simultaneousGesture(TapGesture().onEnded{
                LumoTouch.emit(.select)
                reaction += 1
            })
            .task(id:cue){
                tilt=0;lift=0;nod=false
                guard !reduced, phase == .active, tryOn == nil else{return}
                let poses:[(Double,Double,Bool,Int)]
                if listening {poses=[(-7,-3,false,330),(-5,0,true,150),(-6,-1,false,690)]}
                else if composing {poses=[(3,2,false,200),(2,3,true,130),(2,3,false,200)]}
                else if family.waiting {poses=[(5,1,false,400),(5,0,true,190),(-3,-2,false,500)]}
                else if reaction==0 {poses=[(-4,-3,false,330),(2,2,true,155),(0,0,false,260)]}
                else if reaction%3==1 {poses=[(-6,2,true,190),(5,-5,false,240),(0,1,true,160)]}
                else if reaction%3==2 {poses=[(7,-1,false,260),(-7,-1,false,310),(0,0,true,125)]}
                else {poses=[(0,3,true,140),(0,-8,false,205),(0,2,true,155),(0,-3,false,175)]}
                for pose in poses {
                    withAnimation(.easeInOut(duration:Double(pose.3)/1000)){tilt=pose.0;lift=pose.1;nod=pose.2}
                    do{try await Task.sleep(for:.milliseconds(pose.3))}catch{return}
                }
                withAnimation(.smooth(duration:0.24)){tilt=listening ? -4:composing ? 2:0;lift=composing ? 3:0;nod=false}
            }
            .accessibilityLabel(report ? "拿着课后小结的 Lumo":reading ? "正在读书的 Lumo":listening ? "正在听你说话的 Lumo":"Lumo")
            .accessibilityAction(named:Text("打招呼")){reaction+=1}
    }
}

struct Tile<Content:View>:View {
    @ViewBuilder let content:Content
    var body:some View {
        VStack(alignment:.leading,spacing:14){content}
            .frame(maxWidth:.infinity,alignment:.leading).padding(19)
            .background(.white.opacity(0.91),in:RoundedRectangle(cornerRadius:21,style:.continuous))
            .shadow(color:Color.blue.opacity(0.045),radius:16,y:6)
    }
}
struct CircleIcon:View {
    let name:String
    var body:some View {
        Image(systemName:name).font(.system(size:18,weight:.medium)).frame(width:44,height:44).contentShape(Rectangle())
    }
}
// All marks use the same 26 pt pen grid. A template image keeps native tab selection and VoiceOver.
@MainActor enum PocketMark {
    private static var cache = [String: UIImage]()
    static func image(_ name: String) -> UIImage {
        if let cached = cache[name] { return cached }
        let icon = UIGraphicsImageRenderer(size: CGSize(width:26,height:26)).image { renderer in
            let c = renderer.cgContext
            c.setLineJoin(.round)
            c.setLineCap(.round)
            c.setLineWidth(1.65)
            func stroke(_ points: [CGFloat]...) {
                for p in points {
                    if p.count==2 { c.move(to:CGPoint(x:p[0],y:p[1])) }
                    if p.count==4 { c.move(to:CGPoint(x:p[0],y:p[1])); c.addLine(to:CGPoint(x:p[2],y:p[3])) }
                    if p.count==6 { c.addCurve(to:CGPoint(x:p[4],y:p[5]),control1:CGPoint(x:p[0],y:p[1]),control2:CGPoint(x:p[2],y:p[3])) }
                }
                c.strokePath()
            }
            func circle(_ x:CGFloat,_ y:CGFloat,_ r:CGFloat){
                c.strokeEllipse(in:CGRect(x:x-r,y:y-r,width:r*2,height:r*2))
            }
            func box(_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat,_ r:CGFloat=2){
                c.addPath(UIBezierPath(roundedRect:CGRect(x:x,y:y,width:w,height:h),cornerRadius:r).cgPath)
                c.strokePath()
            }
            switch name {
            case "今天":
                stroke([2,18,24,18],[8,22,18,22],[5.5,18],[5,7,21,7,20.5,18],[13,3,13,6],[3,8,5,10],[23,8,21,10])
            case "讲义":
                stroke([2,5],[6,4,10,5,13,7],[16,5,21,4,24,5],[24,5,24,20],[20,19,16,20,13,22],[9,20,6,19,2,20],[2,20,2,5],[13,7,13,22],[18,5,18,11])
            case "重练":
                stroke([5,8],[10,0,23,3,23,13],[23,25,4,26,3,14],[5,3,5,8],[5,8,10,8],[9,14,12,17],[12,17,17,11])
            case "学情":
                stroke([3,3,3,22],[3,22,23,22],[7,16,12,11],[12,11,16,14],[16,14,22,6],[17,6,22,6],[22,6,22,11])
            case "聊一聊":
                stroke([6,19],[0,16,1,4,12,4],[26,3,28,22,11,20],[11,20,5,23],[5,23,6,19])
                c.setLineWidth(2.15);stroke([10,10,9,12],[17,10,16,12])
                c.setLineWidth(1.4);stroke([11,15],[12,16,14,16,15,15])
            case "课后":
                box(5,4,16,19,2.8);stroke([9,2,9,6],[16,2,16,6],[9,11,17,11],[9,16,14,16])
            case "物理":
                circle(13,13,1.2)
                c.translateBy(x:13,y:13);c.rotate(by:-0.77)
                for _ in 0..<2 { c.strokeEllipse(in:CGRect(x:-12,y:-5,width:24,height:10)); c.rotate(by:.pi/2) }
            case "化学":
                stroke([9,3,17,3],[11,3,11,10],[11,10,4,20],[3,22,4,23,6,23],[6,23,20,23],[22,23,23,22,22,20],[22,20,15,10],[15,10,15,3],[8,15],[12,13,14,17,18,15])
            case "地理":
                circle(13,13,10)
                stroke([3,13,23,13],[13,3],[6,9,8,19,13,23],[19,18,19,8,13,3])
            case "生物":
                stroke([4,22,15,11],[7,19],[1,8,15,6,22,4],[22,12,20,23,7,19])
            case "历史":
                stroke([2,9,13,3],[13,3,24,9],[2,9,24,9],[6,12,6,19],[13,12,13,19],[20,12,20,19],[3,22,23,22])
            case "思想政治","政治":
                stroke([13,3,13,22],[7,22,19,22],[4,7,22,7])
                for x:CGFloat in [6,20] { stroke([x,7,x-4,15],[x-4,15,x+4,15],[x+4,15,x,7],[x-4,15],[x-3,19,x+3,19,x+4,15]) }
            case "信息技术":
                box(2,4,22,15);stroke([13,19,13,22],[8,22,18,22],[7,9,10,12],[10,12,7,14],[13,14,17,14])
            default:
                box(5,3,16,20);stroke([9,3,9,23],[13,8,17,8])
            }
        }.withRenderingMode(.alwaysTemplate)
        cache[name] = icon
        return icon
    }
}
struct SubjectMark:View {
    let subject:String
    var body:some View {
        Image(uiImage:PocketMark.image(subject)).resizable().frame(width:21,height:21)
            .foregroundStyle(Color.ink).frame(width:31,height:38).accessibilityLabel(subject)
    }
}
