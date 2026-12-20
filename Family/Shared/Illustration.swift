import SwiftUI

extension Color {
    static let luma=Color(red:0.24,green:0.46,blue:0.95)
    static let ink=Color(red:0.10,green:0.15,blue:0.23)
    static let muted=Color(red:0.33,green:0.39,blue:0.48)
    static let paper=Color(red:0.955,green:0.965,blue:0.985)
    static let mint=Color(red:0.03,green:0.51,blue:0.45)
}
struct Headwear:View{
    let name:String
    var body:some View{
        Canvas{ctx,size in
            let z=min(size.width/180,size.height/152)
            ctx.translateBy(x:(size.width-180*z)/2,y:(size.height-152*z)/2);ctx.scaleBy(x:z,y:z)
            let blue=Color(red:0.42,green:0.69,blue:1),sky=Color(red:0.80,green:0.91,blue:1)
            let mint=Color(red:0.51,green:0.82,blue:0.69),cream=Color(red:1,green:0.93,blue:0.74)
            let amber=Color(red:1,green:0.71,blue:0.29),peach=Color(red:1,green:0.55,blue:0.51)
            let cocoa=Color(red:0.82,green:0.61,blue:0.42),lilac=Color(red:0.73,green:0.66,blue:0.97)
            func ink(_ path:Path,_ color:Color?,_ w:CGFloat=1.9){
                if let color{ctx.fill(path,with:.color(color))}
                ctx.stroke(path,with:.color(Color.ink),style:.init(lineWidth:w,lineCap:.round,lineJoin:.round))
            }
            func oval(_ x:CGFloat,_ y:CGFloat,_ rx:CGFloat,_ ry:CGFloat,_ fill:Color,_ w:CGFloat=1.9){
                ink(Path(ellipseIn:CGRect(x:x-rx,y:y-ry,width:rx*2,height:ry*2)),fill,w)
            }
            func path(_ color:Color?,_ points:[CGFloat]...){
                var p=Path()
                for v in points {
                    if v.count==4{p.addQuadCurve(to:CGPoint(x:v[2],y:v[3]),control:CGPoint(x:v[0],y:v[1]))}
                    else if p.isEmpty{p.move(to:CGPoint(x:v[0],y:v[1]))}
                    else{p.addLine(to:CGPoint(x:v[0],y:v[1]))}
                }
                if color != nil{p.closeSubpath()}
                ink(p,color)
            }
            func star(_ x:CGFloat,_ y:CGFloat,_ r:CGFloat){
                var p=Path()
                for i in 0..<10{
                    let a=Double(i)*Double.pi/5-Double.pi/2
                    let k=i%2==0 ? r:r*0.49
                    let point=CGPoint(x:x+cos(a)*k,y:y+sin(a)*k)
                    if i==0{p.move(to:point)}else{p.addLine(to:point)}
                }
                p.closeSubpath();ink(p,cream,1.35)
            }
            func cap(_ color:Color){
                path(color,[47,41],[55,-9,108,18],[123,24,128,37],[81,28,47,41])
                path(color,[48,37],[87,23,128,34],[140,40,126,43],[78,36,46,46],[40,44,48,37])
            }
            func buds(){
                path(nil,[87,30],[86,18,78,12]);path(mint,[84,20],[66,25,63,7],[82,4,84,20])
                path(mint,[85,20],[89,1,107,5],[103,19,85,20])
            }
            switch name{
            case "纸船船长":
                path(sky,[52,22],[75,24],[91,6],[105,22],[124,16],[112,37],[69,42])
                path(nil,[52,22],[88,32],[124,16]);path(nil,[75,24],[105,22]);path(blue,[89,32],[112,37],[124,16])
            case "蓝莓画家":
                path(nil,[82,19],[80,9,89,5])
                oval(81,24,39,15,blue)
                path(.luma,[53,34],[79,20,115,25],[116,32],[78,28,55,41])
                oval(70,20,5,2,sky,1)
            case "新芽":buds()
            case "星星邮差":
                cap(blue);star(86,23,11)
                path(cream,[105,113],[140,107],[143,130],[108,136]);path(nil,[105,113],[125,124],[140,107])
            case "小熊饼干","竹林熊猫":
                let panda=name=="竹林熊猫"
                for x:CGFloat in [56,117]{oval(x,23,16,15,panda ? .ink:cocoa);oval(x,23,9,8,panda ? .white:cream)}
                cap(panda ? .white:cocoa)
                if panda{path(mint,[98,28],[106,7,129,13],[121,29,98,28])}
                else{for x:CGFloat in [72,85,96]{oval(x,x==85 ? 19:25,2,2,.ink)}}
            case "月光水手":
                path(.white,[54,13],[87,25,119,10],[114,37],[63,41])
                path(blue,[61,31],[115,27],[115,37],[62,41])
                path(cream,[88,10],[65,26,94,32],[102,28,103,23],[85,29,88,10])
            case "青蛙雨帽":
                cap(mint)
                for x:CGFloat in [68,104]{oval(x,18,13,14,mint);oval(x,17,9,9,.white);oval(x+1,17,3,4,.ink)}
                path(nil,[81,28],[86,32,92,27])
            case "橘子汽水":
                oval(84,22,20,19,amber);oval(84,22,15,14,cream)
                path(nil,[84,9],[84,35]);path(nil,[71,16],[97,28]);path(nil,[71,28],[97,16])
                for x:CGFloat in [110,116,119]{oval(x,x==116 ? 10:24,3,3,sky,1.3)}
            case "雪夜围巾":
                path(peach,[39,78],[65,111,139,86],[134,100],[57,118,39,92])
                path(peach,[50,91],[68,96],[44,126],[30,118]);path(nil,[37,110],[50,118])
                oval(86,14,10,10,.white);path(blue,[54,34],[84,4,118,29],[90,25,54,34])
            case "薄荷耳机","云朵飞行家":
                path(nil,[38,69],[45,-10,124,21],[143,40,144,66])
                for x:CGFloat in [42,141]{oval(x,69,10,19,name=="薄荷耳机" ? mint:amber);oval(x,68,4,11,.white)}
                if name=="云朵飞行家"{
                    path(nil,[43,42],[138,38])
                    for x:CGFloat in [70,106]{oval(x,39,17,12,cocoa);oval(x,39,13,9,sky);path(nil,[x-5,40],[x,34])}
                }
            case "小狐狸":
                path(amber,[45,45],[42,4],[77,26],[107,24],[135,4],[137,44],[91,32,89,51],[76,34,45,45])
                path(cream,[53,34],[50,17],[65,28]);path(cream,[112,29],[129,16],[126,34])
                oval(89,47,5,3,.ink)
            case "远山探险":
                cap(cream);path(mint,[63,31],[77,15],[86,24],[97,10],[115,31]);path(.white,[90,19],[97,10],[103,18])
            case "草莓蛋糕":
                path(peach,[62,18],[113,18],[116,39],[58,39]);path(.white,[58,27],[60,4,83,16],[109,1,116,19],[115,36,101,24],[89,39,79,24],[68,35,58,27])
                oval(87,13,9,10,peach);path(mint,[78,6],[87,3],[96,5],[87,9])
            case "鲸鱼观察员":
                path(blue,[54,27],[82,1,105,23],[115,6,125,10],[125,20,114,24],[126,26,123,35],[110,36,105,30],[68,59,54,27])
                oval(70,28,2,2,.ink);path(nil,[76,16],[75,3,65,7]);path(nil,[76,16],[80,1,89,6])
            case "向日葵":
                for i in 0..<10{let a=Double(i)*0.62831853;oval(63+16*cos(a),26+16*sin(a),7,7,cream,1.4)}
                oval(63,26,12,12,amber);path(mint,[77,29],[97,14,102,26],[89,37,77,29])
            case "星球漫游":
                oval(85,24,20,20,lilac)
                path(cream,[65,25],[26,48,97,30],[146,11,103,18],[132,13,88,25],[56,34,65,25]);star(118,9,6)
            case "蜂蜜罐":
                cap(amber);path(nil,[70,16],[67,20,66,31]);path(nil,[100,16],[105,20,106,31])
                oval(113,15,13,8,sky);oval(130,16,8,11,sky);oval(120,27,15,10,amber);path(nil,[119,18],[116,36]);oval(128,27,1,1,.ink)
            case "魔术时刻":
                oval(87,37,44,6,lilac)
                path(.luma,[59,36],[73,2],[101,5],[116,18],[95,15],[109,36]);star(83,22,11)
            case "珊瑚潜水":
                path(peach,[122,78],[140,71],[146,21],[156,21],[148,76],[122,86])
                path(sky,[50,39],[86,23,124,37],[120,51],[55,54]);path(nil,[88,32],[88,51])
                oval(152,10,4,4,sky)
            case "龙舟小将":
                path(peach,[46,38],[135,31],[138,43],[45,51])
                path(peach,[131,35],[160,20],[152,39],[164,47],[131,42]);oval(89,41,12,12,amber);star(89,41,8)
            case "极光王冠":
                path(lilac,[54,12],[76,27],[88,4],[102,26],[125,9],[116,40],[63,43]);star(89,30,10)
            default:break
            }
        }
    }
}

struct CompanionDrawing:View,Animatable {
    let outfit:String
    var reading=true
    var report=false
    var nod=false
    var gaze=0.0
    var attention=0.0
    var microphone=false
    var animatableData:AnimatablePair<Double,Double>{
        get{AnimatablePair(gaze,attention)}
        set{gaze=newValue.first;attention=newValue.second}
    }
    var body:some View{
        ZStack{
            Canvas{ctx,size in
                let z=min(size.width/180,size.height/152)
                ctx.translateBy(x:(size.width-180*z)/2,y:(size.height-152*z)/2)
                ctx.scaleBy(x:z,y:z)
                let ink=Color.ink,blue=Color.luma,pale=Color(red:0.79,green:0.87,blue:1)
                func draw(_ path:Path,_ fill:Color?=nil,_ width:Double=2,_ stroke:Color=Color.ink){
                    if let fill{ctx.fill(path,with:.color(fill))}
                    ctx.stroke(path,with:.color(stroke),style:.init(lineWidth:width,lineCap:.round,lineJoin:.round))
                }
                func oval(_ x:Double,_ y:Double,_ w:Double,_ h:Double,_ fill:Color,_ width:Double=2){
                    draw(Path(ellipseIn:CGRect(x:x,y:y,width:w,height:h)),fill,width)
                }
                func line(_ a:Double,_ b:Double,_ c:Double,_ d:Double,_ width:Double=2,_ color:Color=Color.ink){
                    var p=Path();p.move(to:.init(x:a,y:b));p.addLine(to:.init(x:c,y:d));draw(p,nil,width,color)
                }
                func curve(_ x:Double,_ y:Double,_ controls:[[Double]],_ fill:Color?=nil,_ width:Double=2,_ stroke:Color=Color.ink){
                    var p=Path();p.move(to:.init(x:x,y:y))
                    for v in controls{
                        if v.count==2{p.addLine(to:.init(x:v[0],y:v[1]))}
                        else{p.addCurve(to:.init(x:v[4],y:v[5]),control1:.init(x:v[0],y:v[1]),control2:.init(x:v[2],y:v[3]))}
                    }
                    draw(p,fill,width,stroke)
                }
                if !reading {ctx.translateBy(x:-25,y:-5);ctx.scaleBy(x:1.24,y:1.24)}
                if reading || report{
                    curve(44,89,[[36,50,53,21,89,21],[128,20,149,51,139,89],[136,112,106,127,78,119],[61,115,49,106,44,89]],.white,2.1)
                }else{
                    let outline=Color.black.opacity(0.48)
                    curve(118,29,[[81,6,38,34,42,78],[44,106,65,119,91,119],[120,119,140,100,140,73],[140,59,135,46,129,41]],nil,1.55,outline)
                    let wave=attention*5
                    draw(Path(ellipseIn:CGRect(x:38,y:94+wave,width:18,height:14)),.white,1.55,outline)
                    draw(Path(ellipseIn:CGRect(x:126,y:94-wave,width:18,height:14)),.white,1.55,outline)
                    let blush=Color(red:0.98,green:0.73,blue:0.68).opacity(0.50)
                    ctx.fill(Path(ellipseIn:CGRect(x:42+gaze,y:75,width:16,height:7)),with:.color(blush))
                    ctx.fill(Path(ellipseIn:CGRect(x:110+gaze,y:74,width:16,height:7)),with:.color(blush))
                }
                line(122,22,126-attention*3,10-attention*4,4,blue);line(131,28,142+attention*3,19-attention*3,4,blue)
                if !reading && (report || microphone){
                    oval(34,64,16,31,pale,1.8);oval(135,63,15,31,pale,1.8)
                    curve(144,90,[[144,102,133,109,114,109]],nil,2.1)
                    line(111,109,117,109,6)
                }
                ctx.translateBy(x:gaze,y:attention * -2.5)
                let dy=nod ? 2.0:0.0
                if nod{line(61,71,70,70,4);line(96,68,105,67,4)}
                else{line(69,62,65,70,5);line(104,60,100,68,5)}
                curve(76,87+dy,[[83,86+dy,94,75+dy,87,75+dy],[82,75+dy,76,90+dy,94,84+dy]],nil,reading ? 2.6:3.6,ink)
                ctx.translateBy(x:-gaze,y:attention * 2.5)
                if report{
                    oval(53,53,27,26,.clear,2);oval(88,51,27,26,.clear,2)
                    curve(80,65,[[83,63,85,63,88,65]])
                    line(11,134,167,134,1.6)
                    curve(37,101,[[55,115,116,113,139,97],[136,123,121,133,95,133],[62,133,48,124,37,101]],blue)
                    curve(45,102,[[119,92],[123,126],[49,136],[45,102]],pale)
                    curve(47,99,[[118,90],[121,124],[51,133],[47,99]],.white)
                    line(58,107,64,111,2.4,blue);line(64,111,71,102,2.4,blue)
                    line(79,105,106,101,1.6);line(81,114,100,111,1.6)
                    oval(39,110,18,14,.white);oval(114,104,18,15,.white)
                }else if reading{
                    line(9,133,171,133,1.7)
                    curve(51,102,[[77,116,115,113,135,98],[132,120,120,129,99,131],[69,132,55,123,51,102]],blue)
                    line(114,116,149,129,7,blue)
                    curve(24,100,[[46,98,69,104,83,114],[90,108,111,102,129,103],[124,129],[101,129,90,130,83,135],[65,129,44,129,31,128],[24,100]],pale)
                    curve(26,93,[[50,94,72,100,83,111],[98,101,119,98,130,98],[122,124],[108,122,95,124,83,132],[65,124,41,123,32,124],[26,93]],.white,1.85)
                    line(83,111,83,130,1.6)
                    curve(40,102,[[52,103,63,106,72,111]],nil,1.6,blue)
                    curve(43,109,[[53,110,60,112,65,114]],nil,1.4,blue)
                    curve(93,113,[[100,109,109,107,117,107]],nil,1.6,blue)
                    curve(113,99,[[111,114],[115,111],[117,114],[120,99]],blue,1.2)
                    oval(23,108,19,14,.white)
                    oval(120,108,18,15,.white)
                    line(140,125,161,88,5,blue);line(140,125,137,132,2)
                }
            }
            if reading || (!report && !microphone) { Headwear(name:outfit).allowsHitTesting(false) }
        }
    }
}
