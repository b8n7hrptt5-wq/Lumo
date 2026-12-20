import Foundation

@main
struct CheckReportFacts {
    static func main() throws {
        let monday="2026-12-28", friday="2027-01-01"
        func fact(_ date:String,_ topic:String,_ text:String)->ClassFact{
            ClassFact(date:date,topic:topic,fact:text)
        }
        let first=fact(monday,"物理 · 第一章 · 位移","首次答错")
        let last=fact(friday,first.topic,"重练答对")
        let other=fact(friday,"生物 · 第二章 · 细胞","在手机上标为学完。")
        let history=Report(format:"luma-family",version:1,days:[],evidence:[])
        let sample=Classroom(history,local:[last,first,last,other])
        func select(_ c:Classroom,_ kind:ReportPeriod,_ anchor:String=friday)->ReportPacket{
            c.packet(Briefing(c.days,kind,anchor:anchor))
        }
        let week=select(sample,.week)
        precondition(week.items==[first,last,other] && !week.partial)
        precondition(select(sample,.month).items==[last,other])
        precondition(select(sample,.day,monday).items==[first])
        precondition(select(sample,.day,"2026-12-31").items.isEmpty)
        precondition(sample.available(.week).count==1)
        let readings=(0..<105).map{fact(friday,"物理 · 第一章 · 小节\($0)","读过本节。")}
        let subjects=["生物","化学","地理","历史","信息技术","政治"].map{
            fact(friday,$0+" · 第一章 · 第一节","在手机上标为学完。")
        }
        let crowded=Classroom(history,local:readings+subjects+[first,last])
        let packet=select(crowded,.week)
        precondition(packet.partial && packet.items.count==80)
        precondition(subjects.allSatisfy{packet.items.contains($0)})
        precondition(packet.items.contains(last))
        let big=fact(friday,"物理 · 测试",String(repeating:"测",count:12000))
        let small=select(Classroom(history,local:[big,other]),.day)
        precondition(small.partial && small.items==[other])
        let messages=try packet.messages()
        let data=Data(messages[1]["content"]!.utf8)
        let sent=try JSONDecoder().decode(ReportPacket.self,from:data)
        precondition(packet==sent)
        func reply(_ texts:[String],_ id:Int=1)throws->String{
            let obj=["paragraphs":texts.map{ReportPacket.Paragraph(source:id,text:$0)}]
            return String(decoding:try JSONEncoder().encode(obj),as:UTF8.self)
        }
        let parts=try packet.parse(reply((1...7).map{"反馈 \($0)"}))
        precondition(parts.count==7)
        for invalid in try [reply([]),reply([" "]),reply(["重复","重复 "]),reply(["越界"],81),reply(["错误"],0),reply((1...9).map{String($0)}),"{}"] {
            precondition((try? packet.parse(invalid))==nil)
        }
        print("PASS day/week/month across year, local records, seven subjects, byte limits, source indices and malformed responses")
    }
}
