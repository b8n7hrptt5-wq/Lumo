import Foundation
@main struct InteractionChecks{
    static func fails<T>(_ op:()throws->T){do{_=try op();fatalError("invalid input accepted")}catch{}}
    static func main()throws{
        let now=Date()
        let old=RecallCard(topic:"s",front:"旧问题是什么？",back:"A",quote:"原文内容",due:now)
        let raw=try JSONEncoder().encode(RecallBook(cards:[old]))
        let book=try JSONDecoder().decode(RecallBook.self,from:raw)
        precondition(book.cards[0].kind == .basic && book.cards[0].front==old.front)
        let source="位移表示物体位置的变化。采样、量化、编码构成三个步骤。时间的单位是秒。"
        let text=#"{"cards":[{"question":9},{"kind":"cloze","quote":"位移表示物体位置的变化。","answer":"位移"},{"kind":"order","question":"数字化步骤","steps":["采样","量化","编码"],"quote":"采样、量化、编码构成三个步骤。"},{"kind":"typing","question":"时间的基本单位","answer":"秒","quote":"时间的单位是秒。"}]}"#
        let cards=try RecallBook.parse(text,topic:"s",source:source,now:now)
        precondition(cards.count==3 && cards[0].front=="〔…〕表示物体位置的变化。")
        precondition(cards[1].back=="采样 → 量化 → 编码" && cards[2].matches(" 秒 "))
        precondition(!old.matches("a") && old.matches("Ａ") && !old.matches("a + b"))
        precondition(cards[1].rated(.easy,at:now).days==4 && cards[0].rated(.again,at:now).due==now.addingTimeInterval(60))
        let reversed=try RecallBook.parse(#"{"cards":[{"kind":"reverse","question":"表示位置变化的量","answer":"位移","quote":"位移表示物体位置的变化。"}]}"#,topic:"s",source:source)
        precondition(reversed.first?.kind == .reverse)
        fails{try RecallBook.parse(text,topic:"s",source:"外部资料")}
        fails{try RecallBook.parse(#"{"cards":[{"kind":"order","question":"排列步骤","steps":["编码","采样","量化"],"quote":"采样、量化、编码构成三个步骤。"}]}"#,topic:"s",source:source)}
        let all=RecallBook(cards:cards+[RecallCard(topic:"s",front:"图",back:"不导出照片",quote:"",mode:.image,mask:.init(x:0,y:0,w:1,h:1))])
        let copy=try JSONDecoder().decode(RecallBook.self,from:JSONEncoder().encode(all))
        precondition(copy==all && !copy.anki.contains("不导出照片") && copy.clozeAnki.contains("{{c1::位移}}") && copy.clozeRows.count==1)
        print("PASS 6 card modes, prior records, scheduling, source and order validation, cloze export")
        let token=UUID().uuidString,dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathComponent("Luma 自用 · "+token.prefix(8))
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        defer{try? FileManager.default.removeItem(at:dir.deletingLastPathComponent())}
        try Data(token.utf8).write(to:dir.appendingPathComponent("Luma.id"))
        let a=try AnswerRelay.open(dir,token:token,label:"第 1 题",now:now)
        let jpeg=Data([255,216,255,17,255,217])
        fails{try AnswerRelay.current(dir,token:UUID().uuidString)}
        fails{try AnswerRelay.open(dir,token:token,label:"其他设备")}
        fails{try AnswerRelay.send(jpeg,to:dir,ticket:a,now:now.addingTimeInterval(301))}
        fails{try AnswerRelay.send(Data([0]),to:dir,ticket:a)}
        try AnswerRelay.send(jpeg,to:dir,ticket:a)
        fails{try AnswerRelay.send(jpeg,to:dir,ticket:a)}
        let received=try AnswerRelay.receive(dir,a)
        precondition(received==jpeg)
        AnswerRelay.close(dir,a)
        let b=try AnswerRelay.open(dir,token:token,label:"第 2 题")
        fails{try AnswerRelay.send(jpeg,to:dir,ticket:a)}
        AnswerRelay.close(dir,a)
        let pending=try AnswerRelay.current(dir,token:token)
        precondition(b==pending)
        AnswerRelay.close(dir,b)
        let names=try FileManager.default.contentsOfDirectory(atPath:dir.path)
        precondition(names==["Luma.id"])
        let family=dir.deletingLastPathComponent().appendingPathComponent("Luma 家长 · "+token.prefix(8))
        try FileManager.default.moveItem(at:dir,to:family)
        fails{try AnswerRelay.open(family,token:token,label:"禁止")}
        print("PASS private folder, no cross-talk, expiry, duplicates, cancellation and cleanup")
        for speech in [true,false] {
            let r=try RecognitionRequest.make(jpeg,speech:speech,key:"fake")
            precondition(r.url?.host=="api.siliconflow.cn" && r.url?.path==(speech ? "/v1/audio/transcriptions":"/v1/chat/completions"))
            let result=Data((speech ? #"{"text":"位移"}"#: #"{"choices":[{"message":{"content":"位移"}}]}"#).utf8)
            let out=try RecognitionRequest.decode(result,status:200,speech:speech)
            precondition(out=="位移")
            fails{try RecognitionRequest.decode(result,status:401,speech:speech)}
        }
        let voice=try Silicon.audioRequest("试音",key:"test",model:"FunAudioLLM/CosyVoice2-0.5B",voice:"alex")
        let payload=try JSONSerialization.jsonObject(with:voice.httpBody!) as! [String:Any]
        precondition(payload["voice"] as? String=="FunAudioLLM/CosyVoice2-0.5B:alex")
        let models=Silicon.models(["data":[["id":"one"],["id":"one"],["id":"two"]]],.chat)
        precondition(models==["one","two"])
        let url=try Silicon.mediaURL(["results":["videos":[["url":"https://example.org/test.mp4"]]]],video:true)
        precondition(url.lastPathComponent=="test.mp4")
        fails{try Silicon.mediaURL(["images":[["url":"file:///tmp/invalid"]]],video:false)}
        let photo=try Silicon.mediaURL(["images":[["url":"https://example.org/result.png"]]],video:false)
        precondition(photo.pathExtension=="png")
        print("PASS simulated SiliconFlow model list, voice, OCR, ASR, photo and video, no network")
    }
}
