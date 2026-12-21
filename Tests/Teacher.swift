// This target cannot be built without the offline CHECK branch of PrivateTeacher.
#if !CHECK
#error("Compile this test with -D CHECK. Production Keychain and transport must be excluded.")
#endif
import Foundation

@main @MainActor
struct TeacherTest {
    nonisolated static let question=#"{"question":"x","lesson":null,"history":[]}"#
    static let plan=#"{"day":"2090-12-18","coreBudget":50,"extraBudget":10,"tasks":[{"id":"L1","subject":"信息技术","kind":"learn","phase":3,"minutes":12,"min":10,"max":15,"deadline":"2091-01-04"}]}"#
    static let answer=#"{"reply":"ok","note":"n","extra":"discard"}"#
    static func packet(_ text:String,finish:String="stop",usage:[String:Any]=["prompt_tokens":10,"completion_tokens":2]) throws -> Data {
        try JSONSerialization.data(withJSONObject:["choices":[["finish_reason":finish,"message":["content":text]]],"usage":usage])
    }
    static func expectFailure(_ teacher:PrivateTeacher,_ type:String="ask",_ body:String=question) async {
        do {_=try await teacher.ask(type,content:body);preconditionFailure("unexpected success")}
        catch is TeacherError {} catch {preconditionFailure("unexpected error type")}
    }
    static func main() async throws {
        let suite="study.luma.test.offline."+UUID().uuidString
        let local=UserDefaults(suiteName:suite)!
        defer {local.removePersistentDomain(forName:suite)}
        let teacher=PrivateTeacher(testStore:local)
        let ask=try TeacherRequest(type:"ask",content:question),quota=ask.reserve
        func reply(_ json:String)throws->[String:Any] {
            let raw=try JSONSerialization.jsonObject(with:packet(json)) as! [String:Any]
            return try ask.answer(raw)
        }
        let program=try reply(#"{"program":[{"name":"select","source":"due"},{"name":"read","when":"found","index":1}],"reply":"不应显示"}"#)
        precondition((program["program"] as? [[String:Any]])?.count==2 && program["reply"] as? String != "不应显示")
        for malformed in [#"{"program":[{"name":"open"}],"tool":{"name":"confirm"}}"#,#"{"program":[]}"#,#"{"program":[{"name":"read","index":{}}]}"#]{
            let result=try reply(malformed)
            precondition(result["program"]==nil && result["tool"]==nil)
        }
        let wear=try reply(#"{"reply":"made up","tool":{"name":"outfit","look":"random"},"preference":{"topic":"a","text":"b","quote":"c"}}"#)
        precondition((wear["tool"] as? [String:String])?["name"]=="outfit" && wear["preference"]==nil && wear["reply"] as? String != "made up")
        for json in [#"{"tool":{"name":"delete"}}"#,#"{"tool":{"name":"confirm","yes":true}}"#,
                     #"{"tool":{"name":"music","on":1}}"#,#"{"tool":{"name":"timer","seconds":true}}"#,
                     #"{"tool":{"name":"buddy","look":"daily","script":"x"}}"#] {
            let rejected=try reply(json)
            precondition(rejected["tool"]==nil)
        }
        for json in [#"{"tool":{"name":"timer","seconds":150}}"#,#"{"tool":{"name":"buddy","look":"daily"}}"#,
                     #"{"tool":{"name":"music","on":false}}"#] {
            let accepted=try reply(json)
            precondition(accepted["tool"] != nil)
        }
        let schedule=try TeacherRequest(type:"plan",content:plan)
        if let sample=CommandLine.arguments.dropFirst().first {
            _=try TeacherRequest(type:"plan",content:sample)
        }
        let chat=teacher.slot("chat"),plans=teacher.slot("plan")
        func total()->Int {local.integer(forKey:chat)}
        var sent=0
        teacher.testSend={ request in
            sent+=1
            precondition(request.url?.absoluteString=="https://api.deepseek.com/chat/completions")
            precondition(request.httpMethod=="POST" && request.value(forHTTPHeaderField:"Authorization")=="Bearer dummy")
            let serialized=String(decoding:request.httpBody!,as:UTF8.self)
            precondition(!serialized.contains("dummy"))
            return (try packet(answer),200)
        }
        await expectFailure(teacher)
        local.set(true,forKey:"teacher.active")
        local.set(quota,forKey:"limit.chat")
        await expectFailure(teacher) // No test key. No production Keychain code in this binary.
        teacher.testKey="bad\nsecret"
        await expectFailure(teacher)
        precondition(sent==0 && total()==0)
        teacher.testKey="dummy"
        local.set(quota-1,forKey:"limit.chat")
        await expectFailure(teacher)
        local.set(quota,forKey:"limit.chat")
        precondition(sent==0)
        let first=try await teacher.ask("ask",content:question)
        precondition(total()==36 && sent==1 && first["reply"] as? String=="ok" && first["extra"]==nil)
        precondition(local.integer(forKey:plans)==0)
        await expectFailure(teacher)
        precondition(sent==1)
        local.set(schedule.reserve,forKey:"limit.plan")
        teacher.testSend={_ in (try packet(#"{"order":["L1"],"minutes":{"L1":12}}"#),200)}
        let ordered=try await teacher.ask("plan",content:plan)
        precondition(ordered["order"] as? [String]==["L1"] && local.integer(forKey:plans)==36 && total()==36)
        // Corrupt defaults must not trap on subtraction or make negative spending available.
        for value:Any in [Int.min,Int.max,-1,"20",true] {
            local.set(value,forKey:chat)
            await expectFailure(teacher)
        }
        local.set(0,forKey:chat)
        local.set(Int.max,forKey:"limit.chat")
        await expectFailure(teacher)
        local.set(20*quota,forKey:"limit.chat")
        for data in [#"{"question":"x","raw":"private"}"#,#"{"question":"x","lesson":{"paragraphs":["a"],"answer":"x"}}"#,
                     #"{"question":"x","history":[{"question":"y","reply":"z","audio":"x"}]}"#,String(repeating:"A",count:42001)] {
            await expectFailure(teacher,"ask",data)
        }
        await expectFailure(teacher,"unknown")
        await expectFailure(teacher,"plan",plan.replacingOccurrences(of:"信息技术",with:"private"))
        precondition(total()==0)
        // No charge can be estimated from negative, missing or oversized usage.
        for a:Any in [0,-1,1.25,true,Int.max,"1"] {
            precondition(ask.cost(["usage":["prompt_tokens":a,"completion_tokens":1]])==quota)
        }
        precondition(ask.cost([:])==quota)
        let invalidPayloads=["",#"{"reply":" "}"#,"[]","{}"]
        for message in invalidPayloads {
            let raw=try JSONSerialization.jsonObject(with:packet(message)) as! [String:Any]
            do{_=try ask.answer(raw);preconditionFailure("invalid chat accepted")}catch is TeacherError{}
        }
        let before=total()
        for code in [400,401,402,403,422,429] {
            teacher.testSend={_ in (Data(),code)}
            await expectFailure(teacher);precondition(total()==before)
        }
        var attempts=0
        teacher.testSend={_ in attempts+=1;throw URLError(.timedOut)}
        await expectFailure(teacher);precondition(total()==quota && attempts==1)
        teacher.testSend={_ in (Data(),503)}
        await expectFailure(teacher);precondition(total()==2*quota)
        teacher.testSend={_ in (Data("invalid".utf8),200)}
        await expectFailure(teacher);precondition(total()==3*quota)
        teacher.testSend={_ in (try packet(answer,finish:"length"),200)}
        await expectFailure(teacher);precondition(total()==3*quota+36)
        teacher.testSend={_ in (try packet(answer,usage:["prompt_tokens":true,"completion_tokens":2]),200)}
        _=try await teacher.ask("ask",content:question)
        precondition(total()==4*quota+36)
        let goodLesson=#"{"question":"x","lesson":{"subject":"物理","unit":"u","section":"s","paragraphs":["a"],"table":[["a"]]},"summary":"summary","history":[{"question":"q","reply":"a"}]}"#
        let explain=try TeacherRequest(type:"explain",content:goodLesson)
        let response=try explain.answer(["choices":[["finish_reason":"stop","message":["content":#"{"steps":[{"paragraph":1,"text":"第一句"},{"paragraph":1,"text":"第二句"}],"note":"短注"}"#]]]])
        precondition(response["reply"] as? String=="第一句\n\n第二句")
        for bad in [#"{"steps":[]}"#,#"{"steps":[{"paragraph":2,"text":"错位"}]}"#,
                    #"{"steps":[{"paragraph":true,"text":"越界"}]}"#,#"{"steps":[{"paragraph":1,"text":" "}]}"#] {
            do {_=try explain.answer(["choices":[["finish_reason":"stop","message":["content":bad]]]]);preconditionFailure("bad guide")}
            catch is TeacherError {}
        }
        _=try TeacherRequest(type:"morning",content:#"{"brief":"b","question":"q","history":[]}"#)
        // Simulate a reply arriving after opt-out. Re-enabling must not receive a stale answer.
        var release:CheckedContinuation<Void,Never>?
        teacher.testSend={_ in
            await withCheckedContinuation{release=$0}
            return (try packet(answer),200)
        }
        let start=total()
        let earlier=Task {await expectFailure(teacher)}
        while release==nil {await Task.yield()}
        let onHold=total()
        do{try teacher.reserveVoice(1);preconditionFailure("voice changed an unsettled debit")}catch is TeacherError{}
        do{try teacher.setVoiceChatBudget(1);preconditionFailure("budget changed mid-request")}catch is TeacherError{}
        precondition(total()==onHold)
        await expectFailure(teacher)
        try teacher.disable(remove:true)
        precondition(teacher.testKey==nil)
        teacher.testKey="dummy"
        local.set(true,forKey:"teacher.active")
        teacher.testSend={_ in (try packet(answer),200)}
        _=try await teacher.ask("ask",content:question)
        release?.resume();await earlier.value
        precondition(total()==start+quota+36)
        try teacher.disable(remove:false)
        let status=teacher.status()
        precondition(status["enabled"] as? Bool==false && !String(describing:status).contains("dummy"))
        // Switching endpoints retains both monthly spending ledgers but never
        // transfers a key, silently falls back, or unlocks an active draft job.
        precondition(teacher.providerID=="deepseek")
        precondition(AIProvider.deepseek.service.hasSuffix(".DeepSeek"))
        precondition(AIProvider.openai.service != AIProvider.deepseek.service)
        for from in AIProvider.allCases {
            for to in AIProvider.allCases {
                precondition(PrivateTeacher.permits(to,from:from,locked:false))
                precondition(PrivateTeacher.permits(to,from:from,locked:true)==(to==from))
            }
        }
        let guide=try StudySkills.instruction("ask")
        let morning=try StudySkills.instruction("morning")
        let planGuide=try StudySkills.instruction("plan")
        precondition([guide,morning].allSatisfy{$0.contains("不列选项") && $0.contains("改变一个变量") && $0.contains("停止追问")})
        precondition(!planGuide.contains("不列选项") && planGuide.contains("分布练习"))
        let original=try JSONSerialization.jsonObject(with:ask.json) as! [String:Any]
        precondition(original["model"] as? String=="deepseek-flash" && original["max_tokens"] as? Int==ask.output)
        precondition(original["max_completion_tokens"]==nil && original["reasoning_effort"]==nil)
        let open=try TeacherRequest(type:"ask",content:question,provider:.openai)
        let openLimit=open.reserve
        precondition(openLimit==open.json.count+256+4*open.output)
        precondition(open.cost(["usage":["prompt_tokens":10,"completion_tokens":2]])==18)
        precondition(open.cost(["usage":["prompt_tokens":10,"completion_tokens":Int.max]])==openLimit)
        precondition(open.cost([:])==openLimit)
        let previous=total()
        var other=0
        teacher.testSend={request in
            other+=1
            precondition(request.url?.absoluteString=="https://api.openai.com/v1/chat/completions")
            precondition(request.value(forHTTPHeaderField:"Authorization")=="Bearer dummy-openai")
            let body=try JSONSerialization.jsonObject(with:request.httpBody!) as! [String:Any]
            precondition(body["model"] as? String=="gpt-6-luna")
            precondition(body["max_completion_tokens"] as? Int==open.output)
            precondition(body["max_tokens"]==nil && body["thinking"]==nil)
            precondition(body["reasoning_effort"] as? String=="none" && body["store"] as? Bool==false)
            precondition(body["service_tier"] as? String=="default")
            precondition((body["response_format"] as? [String:String])?["type"]=="json_object")
            return (try packet(answer),200)
        }
        local.set(true,forKey:"teacher.active")
        local.set("openai",forKey:"teacher.provider")
        local.set(previous+openLimit,forKey:"limit.chat")
        await expectFailure(teacher) // Stored DeepSeek key cannot authorize OpenAI.
        precondition(other==0 && total()==previous)
        teacher.testOpenAIKey="dummy-openai"
        local.set(previous+openLimit-1,forKey:"limit.chat")
        await expectFailure(teacher)
        precondition(other==0 && total()==previous)
        local.set(previous+openLimit,forKey:"limit.chat")
        let result=try await teacher.ask("ask",content:question)
        precondition(result["reply"] as? String=="ok" && other==1 && total()==previous+18)
        precondition(teacher.providerID=="openai" && teacher.status()["model"] as? String=="gpt-6-luna")
        precondition(!String(describing:teacher.status()).contains("dummy"))
        let lesson=#"{"level":"基础","subject":"物理","unit":"运动","section":"位移","paragraphs":["位移只由起点和终点决定，方向由起点指向终点。"]}"#
        let lessonCost=try teacher.estimateLesson(lesson)
        let openDraft=try TeacherRequest(type:"lesson",content:lesson,provider:.openai)
        precondition(lessonCost==openDraft.reserve)
        local.set("external-provider",forKey:"teacher.provider")
        local.set(999999,forKey:"limit.chat")
        await expectFailure(teacher)
        precondition(other==1 && teacher.status()["enabled"] as? Bool==false)
        local.set("deepseek",forKey:"teacher.provider")
        let deepDraft=try TeacherRequest(type:"lesson",content:lesson)
        let estimate=try teacher.estimateLesson(lesson)
        precondition(estimate==deepDraft.reserve && estimate>lessonCost)
        precondition(total()==previous+18)
        try teacher.disable(remove:true)
        precondition(teacher.testKey==nil && teacher.testOpenAIKey==nil && total()==previous+18)
        // Voice-only setup must not opt a learner into either text model.
        let beforeVoice=total(),beforePlan=local.integer(forKey:plans)
        try teacher.setVoiceChatBudget(0)
        do{try teacher.reserveVoice(1);preconditionFailure("zero budget")}catch is TeacherError{}
        for invalid in [Int.min,-1,1_000_000_001,Int.max] {
            do{try teacher.setVoiceChatBudget(invalid);preconditionFailure("bad budget")}catch is TeacherError{}
            do{try teacher.reserveVoice(invalid);preconditionFailure("bad debit")}catch is TeacherError{}
        }
        try teacher.setVoiceChatBudget(beforeVoice+1200)
        do{try teacher.reserveVoice(0);preconditionFailure("zero debit")}catch is TeacherError{}
        do{try teacher.reserveVoice(1201);preconditionFailure("over budget")}catch is TeacherError{}
        precondition(total()==beforeVoice)
        try teacher.reserveVoice(800)
        try teacher.reserveVoice(400)
        precondition(total()==beforeVoice+1200 && local.integer(forKey:plans)==beforePlan)
        let voiceOnly=teacher.status()
        precondition(voiceOnly["enabled"] as? Bool==false && voiceOnly["chatUsed"] as? Int==total())
        await expectFailure(teacher)
        do{try teacher.reserveVoice(1);preconditionFailure("cash left after exact debit")}catch is TeacherError{}
        try teacher.setVoiceChatBudget(total()+quota-1)
        teacher.testKey="dummy"
        local.set(true,forKey:"teacher.active")
        local.set(true,forKey:"teacher.chatEnabled")
        await expectFailure(teacher)
        precondition(total()==beforeVoice+1200)
        // A plan-only authorization and a voice budget must not enable chat.
        local.removeObject(forKey:"teacher.chatEnabled")
        local.set(0,forKey:"limit.chat")
        try teacher.setVoiceChatBudget(1_000_000)
        precondition(teacher.status()["chatEnabled"] as? Bool==false)
        await expectFailure(teacher)
        precondition(total()==beforeVoice+1200)
        local.set(true,forKey:chat)
        do{try teacher.reserveVoice(1);preconditionFailure("malformed ledger accepted")}catch is TeacherError{}
        precondition(local.object(forKey:chat) as? Bool==true)
        do {
            let isolated=UserDefaults(suiteName:suite+".empty")!
            defer{isolated.removePersistentDomain(forName:suite+".empty")}
            let provider=PrivateTeacher(testStore:isolated)
            provider.testKey="dummy"
            isolated.set(true,forKey:"teacher.active")
            isolated.set(quota*5,forKey:"limit.chat")
            var calls=0
            provider.testSend={_ in
                calls+=1
                return (try packet(calls==2 ? answer:"    "),200)
            }
            let recovered=try await provider.ask("ask",content:question)
            precondition(calls==2 && recovered["reply"] as? String=="ok")
            await expectFailure(provider)
            precondition(calls==4)
            print("PASS · empty chat response retried once, repeated empty response stopped")
        }
        print("PASS · independent voice-only setup, shared budget, exact debit, pending text lock")
        print("PASS · isolated providers, draft lock, payloads, budget rates, independent keys and no fallback")
        print("PASS · offline CHECK only: no key, privacy, exact limits, monthly groups, refunds, uncertainty, opt-out, stale replies")
    }
}
