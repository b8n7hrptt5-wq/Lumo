import AppKit
import WebKit

@MainActor
func verifyRelease(_ web: WKWebView, root: URL) {
    Task { @MainActor in
        do {
            for key in ["plan","morning","ask","spoken-question","explain","review","written","variant","verifyVariant","lesson","classReport"] {
                _ = try StudySkills.instruction(key)
            }
            let guide = try StudySkills.handoff()
            guard ["目标和基础","排版模板","要不要做成互动课","未经同意不加互动","适合的都做","独立模型","models.json","待核对.md","advancedSections"].allSatisfy({guide.contains($0)}) else { throw LibraryError.damage }
            print("PASS optional interactive course prompt and original handoff")
            let privateRoot=root.appendingPathComponent("pocket-test")
            let files=privateRoot.appendingPathComponent("Models-"+String(repeating:"0",count:64))
            try FileManager.default.createDirectory(at:files,withIntermediateDirectories:true)
            let manifest=#"{"version":1,"models":[{"subject":"物理","volume":"必修一","unit":"力","section":"s05","title":"斜面","file":"slope.html"}]}"#
            let experiment="<input type=range min=0 max=60 value=30>"
            try Data(manifest.utf8).write(to:files.appendingPathComponent("models.json"))
            try Data(experiment.utf8).write(to:files.appendingPathComponent("slope.html"))
            let snapshot=#"{"student":{"topics":[{"id":"a/s05","subject":"物理","volume":"必修一","unit":"力"},{"id":"b/s05","subject":"物理","volume":"必修二","unit":"力"}]}}"#
            let output=try PocketAssets.pack(snapshot,root:privateRoot)
            let without=try PocketAssets.pack(snapshot,root:nil)
            guard let payload=try JSONSerialization.jsonObject(with:Data(output.json.utf8)) as? [String:Any],
                  let student=payload["student"] as? [String:Any],let topics=student["topics"] as? [[String:Any]],
                  topics.count==2,let labs=topics[0]["labs"] as? [[String:String]],labs.count==1,
                  labs[0]["data"]==Data(experiment.utf8).base64EncodedString(),labs[0]["format"]=="html",
                  topics[1]["labs"]==nil,!without.json.contains("labs"),output.omitted==0 else{throw LibraryError.damage}
            print("PASS opt-in lab sync, exact volume match and attachment contents")
            let assistantRequest=try TeacherRequest(type:"morning",content:#"{"brief":"测试","question":"我想看图","history":[],"preferences":["先画示意图"],"learnPreferences":true,"topics":["图解"]}"#)
            let modelTurn=try assistantRequest.answer(["choices":[["finish_reason":"stop","message":["content":#"{"reply":"好。","intent":"agenda","preference":{"topic":"图解","quote":"我想看图","text":"用图表示"}}"#]]]])
            guard modelTurn["intent"] as? String=="agenda",modelTurn["preference"] != nil else{throw LibraryError.damage}
            let pack=root.appendingPathComponent("test.lumopack")
            for (part,raw) in [
                ("courses/01.json",#"{"version":1,"subject":"物理","title":"运动","source":"测试资料","sections":[{"id":"s01","title":"位移","body":["读图判断位移。"]}],"questions":[]}"#),
                ("papers/01.json",#"{"version":1,"subject":"物理","title":"试卷","minutes":30,"source":"测试卷","questions":[{"id":"q01","type":"text","stem":"写出位移。"}]}"#),
                ("models/models.json",#"{"version":1,"models":[{"title":"模型","subject":"物理","unit":"运动","section":"s01","file":"point.xyz"}]}"#),
                ("models/point.xyz","1\nSample\nH 0 0 0\n")
            ]{
                let file=pack.appendingPathComponent(part)
                try FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
                try Data(raw.utf8).write(to:file)
            }
            let test = """
            await window.ready;
            const check=(ok,why)=>{if(!ok)throw Error(why)};
            const wait=async probe=>{
              for(let i=0;i<150;i++){if(probe())return;await new Promise(r=>setTimeout(r,40))}
              throw Error('Timeout '+probe.toString())
            };
            const click=k=>{const target=document.querySelector('[data-meet="'+k+'"]');check(target,k);target.click()};
            const initial=await host('load');
            check(!initial.state&&!initial.items.length&&!initial.errors.length&&!initial.archives.length,'empty data');
            check(!initial.nickname&&!initial.metLuma&&MeetLuma.active()&&!document.querySelector('#sidebar'),'initial wizard');
            check(!Vaults.personal()&&Vaults.title()==='我的课程'&&!books.length&&!book,'empty vault');
            check(!Tutor.enabled('chat')&&!Tutor.enabled('plan')&&!CloudVoice.ready(),'no services');
            check(!Object.keys(st.planSettings.subjects).length,'no deadlines');
            for(const [code,greeting] of [['en','Hi,'],['ja','こんにちは'],['zh-Hant','你好'],['zh-Hans','你好']]){
              const picker=document.querySelector('[data-ui-language]');
              check(picker,'language picker');
              picker.value=code;picker.dispatchEvent(new Event('change',{bubbles:true}));
              await wait(()=>document.documentElement.lang===code && document.querySelector('#meetTitle').textContent.startsWith(greeting));
              check(page.scrollWidth<=page.clientWidth+1,'language overflow '+code);
            }
            click('skip');click('finish');
            await wait(()=>!MeetLuma.active()&&page.querySelector('[data-act=import]'));
            check((await host('load')).metLuma,'wizard saved');
            page.querySelector('[data-act=import]').click();
            await wait(()=>document.querySelector('[data-meet=codex]'));
            click('codex');click('open-codex');
            await wait(()=>document.querySelector('#skillText')?.textContent.length>100);
            for(const file of ['readers.png','friend-20.svg']){
              const image=new Image();image.src='assets/'+file;await image.decode();
            }
            panel.close();
            await new Promise(r=>setTimeout(r,380));
            Records.open([],st,day());
            check(!!panel.querySelector('.classLetter .bear')&&!panel.querySelector('[data-generate]'),'blank report');
            panel.querySelector('[data-period=月报]').click();
            check(panel.querySelector('.classTools [aria-pressed=true]').textContent==='月报','month');
            const tap=s=>{const el=panel.querySelector(s);check(el,s);el.click()};
            const x=()=>tap(':scope > .close');
            for(const [tab,child] of [['look','readingPrefs'],['look','looks'],['look','wardrobe'],['voice','memory'],['voice','aiSettings'],['voice','studySkills'],['study','planPrefs'],['study','studio'],['files','vaults'],['files','backups']]){
              Panels.settings(tab);
              const btn='[data-pane='+tab+'] [data-act='+child+']';
              tap(btn);
              await wait(()=>!panel.classList.contains('settingsView'));
              check(panel.open&&Panels.parentTab()===tab,'child '+child);
              if(child==='looks'||child==='aiSettings')panel.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
              else x();
              check(panel.open&&panel.classList.contains('settingsView')&&panel.dataset.settingsTab===tab,'return '+child);
              check(document.activeElement===panel.querySelector(btn),'focus '+child);
              x();check(!panel.open,'close settings');
            }
            ReaderFocus.open();x();check(!panel.open,'direct access');
            const sample=Core.fresh();
            Core.unit(sample,'test');
            await host('save',{json:JSON.stringify(sample)});
            const loaded=Core.profile((await host('load')).state), unit=loaded.units.test;
            unit.positions.book={y:42};unit.answers.q={done:true};unit.stars.push('s');
            loaded.days['2031-01-01']={submits:1};
            let failure='';
            try{await host('save',{json:JSON.stringify(loaded)})}catch(e){failure=String(e)}
            check(!failure&&loaded.days!==loaded.units&&unit.positions!==unit.answers&&!unit.models.q&&unit.ink.book.length===0,
              'cross-linked fields '+[loaded.days===loaded.units,unit.positions===unit.answers,unit.ink.book===unit.stars,failure].join('/'));
            const reopened=Core.profile((await host('load')).state);
            check(reopened.units.test.answers.q.done&&reopened.units.test.positions.book.y===42&&!reopened.units.test.models.q,'reopen');
            const fixture={id:'lesson',title:'数据与信息',subject:'信息技术',sections:[{id:'s',title:'信息的表达',body:['测试']}],
               questions:['把十进制数 13 转换成二进制数，结果是多少？','要了解不同地区高中生的睡眠情况，怎样收集数据更合适？','二维码放大后，哪些因素会影响识别？'].map((stem,i)=>({id:'q'+i,key:1,section:'s',stem,options:['甲','乙'],source:'界面测试'}))};
            const rec=Core.unit(st,fixture.id);
            for(const [i,q] of fixture.questions.entries())rec.answers[q.id]={done:true,first:{pick:0},firstDay:i===1?day():day(-2)};
            const timings=[];
            books=Array.from({length:90},(_,i)=>({...fixture,id:'unit'+i,subject:'Test'+(i%7),sections:Array.from({length:6},(_,j)=>({id:'s'+j,title:'Test '+j,body:['Test']}))}));
            for(const sample of books)Core.unit(st,sample.id).answers=rec.answers;
            const loading=action('exam');
            await action('review');
            await loading;
            check(Workspace.current()==='review','late exam load took over navigation');
            const samples=Array.from({length:40},(_,i)=>({id:'paper'+i,raw:JSON.stringify({version:1,title:'Paper '+i,subject:'Test'+(i%7),source:'Fixture',minutes:45,questions:[{id:'one',type:'single',stem:'Question',options:['A','B'],key:0,verified:true,points:2,evidence:'Test'}]})}));
            Exam.init(samples);
            for(let i=0;i<5;i++){
               for(const key of ['books','review','exam']){
                  if(Workspace.current()==='exam')Workspace.dismiss();
                  const a=performance.now();
                  await action(key);
                  const panelView=document.querySelector('dialog[open][data-place]');
                  check(panelView&&panelView.dataset.place===key,'workspace '+key);
                  void panelView.offsetHeight;
                  timings.push(performance.now()-a);
                  await new Promise(r=>setTimeout(r,25));
               }
            }
            Workspace.dismiss();
            Exam.open();
            const clickExam=op=>document.querySelector('#examRoom [data-exam="'+op+'"]').click();
            clickExam('preview:paper0');
            check($('#examRoom').dataset.view==='preview'&&!$('#examRoom [data-response]')&&!st.exams.attempts.length,'read only preview');
            clickExam('prep:paper0');clickExam('start');$('#examRoom [data-response]').click();clickExam('switch');
            await wait(()=>$('#examRoom').dataset.view==='list');
            clickExam('prep:paper1');clickExam('start');clickExam('switch');
            await wait(()=>$('#examRoom').dataset.view==='list');
            clickExam('draft:1');clickExam('resume');
            check($('#examRoom [data-response]').checked&&st.exams.attempts[0].status==='paused','saved answers on paper switch');
            clickExam('leave');await wait(()=>!Exam.visible());
            st.exams.attempts=[];
            for(const b of books)delete st.units[b.id];
            books=[fixture];
            for(let i=0;i<3;i++){
              await action('books');await action('review');await action('exam');
              check(Workspace.current()==='exam','exam navigation');
              Workspace.dismiss();
            }
            await action('review');
            check(Workspace.current()==='review','review navigation');
            tap('[data-bucket=due]');check(panel.querySelectorAll('.mistakeRow').length===2,'filter due');
            tap('[data-bucket=""]');
            tap('[data-remove=ask]');tap('[data-remove=cancel]');check(!rec.answers.q0.removedFromReview,'cancel');
            tap('[data-remove=ask]');tap('[data-remove=confirm]');
            await wait(()=>panel.querySelectorAll('.mistakeRow').length===2);
            check(Core.profile((await host('load')).state).units.lesson.answers.q0.removedFromReview,'persist removal');
            tap('[data-removed]');tap('[data-remove=restore]');
            await wait(()=>panel.querySelectorAll('.mistakeRow').length===3);
            check(!rec.answers.q0.removedFromReview&&rec.answers.q0.first.pick===0,'restore without grade change');
            tap('.mistakeRow summary');await wait(()=>panel.querySelector('[data-cause]'));
            tap('[data-cause]');tap('.mistakeRow summary');
            check(panel.scrollWidth<=panel.clientWidth+1,'review overflow');
            panel.querySelector('h2').focus();
            await new Promise(r=>setTimeout(r,310));
            panel.close();
            check((await host('skillGuide')).includes('双击安装.command'),'launcher');
            for(let attempt=0;attempt<2;attempt++){
              await host('testPack');await Studio.choose('pack');
              check(panel.textContent.includes('新增 '+(1-attempt)+' 个单元'),'pack '+panel.textContent.slice(0,100));
              panel.close();
            }
            const imported=await host('load');
            check(imported.items.length===1&&Studio.canDelete(imported.items[0].id),'pack dedup');
            check((await host('examList')).length===1,'exam file');
            const ref={subject:'物理',unit:'运动',section:'s01'};
            check((await host('modelList',ref)).length===1,'model list');
            check((await host('modelOpen',{...ref,title:'模型',index:0})).format==='xyz','model content');
            await Studio.choose('paste','这是直接打开的笔记。');
            check(books.length===2&&st.route==='book'&&!panel.open,'direct notes');
            const rail=Sidebar.toggle(),before=page.clientHeight;
            const artist=$('#artist');check(artist,'artist missing');
            const simulate=(x)=>artist.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:artist.getBoundingClientRect().top+24,bubbles:true}));
            const ax=artist.getBoundingClientRect().x;
            for(const x of [15,68,20,79])simulate(ax+x);
            if(!matchMedia('(prefers-reduced-motion: reduce)').matches)check(artist.dataset.wave==='yes','portrait gesture');
            artist.click();
            await wait(()=>!!$('#pens'));
            $('#pens [data-pen=mark]').click();
            await new Promise(r=>setTimeout(r,370));
            const tray=$('#pens').getBoundingClientRect(),face=artist.getBoundingClientRect();
            check(page.clientHeight===before,'ink clips article');
            if(rail){
              check(tray.right<=page.getBoundingClientRect().left && tray.bottom<=face.top+1,'tray overlaps '+JSON.stringify([tray,face]));
              check($('#pens').scrollWidth<=$('#pens').clientWidth+1,'tools overflow');
            }
            console.log('tray',tray.width,tray.height);
            artist.click();
            await action('buddies');
            check(panel.querySelectorAll('[data-buddy]').length>=12,'eleven basic friends and daily mode');
            panel.querySelector('[data-buddy="-3"]').click();
            check(st.buddy===-3&&Drawing.portrait().includes('headphones.svg'),'selected friend');
            if(panel.open)panel.close();
            if(rail)Sidebar.toggle();
            Courses.open();
            check(panel.querySelectorAll('[data-act^="deleteCourse:"]').length===2,'catalog removal');
            Workspace.dismiss();if(panel.open)panel.close();
            MeetLuma.home();await wait(()=>CheckIn.active()&&$('#morning form'));
            const speak=text=>{const input=$('#morning input');input.value=text;input.form.requestSubmit()};
            const said=()=>$('#arrivalPrompt').textContent;
            speak('今天学什么');check(said().includes('分钟'),'live agenda '+said());
            $('#arrivalKeys').click();
            const stage=$('.arrivalStage'),rect=q=>$(q).getBoundingClientRect();
            const transcript=$('#morning .chatLog');
            for(let n=0;n<6;n++)Tutor.transcript('可以先看看车窗外的站台，再看看座位上的背包。你选哪个作参照？','能举个例子吗？');
            const settle=()=>new Promise(r=>setTimeout(r,400));
            for(const width of [438,660,980]){
              stage.style.width=width+'px';stage.style.height='448px';stage.style.minHeight='0';
              await settle();
              const side=rect('#arrivalPanel'),frame=rect('.arrivalStage');
              for(const selector of ['.checkIn>.bear','.arrivalDock','.studyActions','.streak']){
                if(!$(selector))continue;
                const r=rect(selector);
                check(r.right<side.left&&r.top>=frame.top&&r.bottom<=frame.bottom&&r.left>=frame.left,'overlap '+selector+' '+width+' '+JSON.stringify([r,side,frame]));
              }
              check(transcript.scrollHeight>transcript.clientHeight&&rect('#morning form').top>=rect('#morning .chatLog').bottom-1,'independent scroll '+width);
            }
            stage.removeAttribute('style');
            $('#morning input').value='未发送的想法';$('#closeWords').click();
            check(!$('#morning input').offsetHeight&&!$('#arrivalPrompt').offsetHeight,'transcript closed');
            $('#arrivalKeys').click();check($('#morning input').value==='未发送的想法','draft retained');
            speak('计时');check(said().includes('几分钟'),'duration followup');
            speak('二十五');check($('.lumoClock time')?.textContent==='25:00','timer '+said());
            speak('暂停计时');check($('.lumoClock button').textContent==='继续','pause');
            speak('取消计时');check(!$('.lumoClock'),'cancel timer');
            const firstLook=outfit();speak('换一身打扮');check(st.outfit!==firstLook&&Number.isInteger(st.outfit),'change look');
            const swap=LumoAssistant.tool({name:'outfit',look:'圆眼镜'},'来点书卷气');
            check(st.outfit===2&&st.buddy===-3&&swap.line.includes('圆眼镜')&&$('.checkIn .bear .wornGlasses'),'model wardrobe '+swap.line);
            const pick=LumoAssistant.tool({name:'buddy',look:'望远镜'},'旁边那位想看看星星');
            check(st.buddy===-7&&st.outfit===2&&pick.line.includes('望远镜'),'independent buddy');
            LumoAssistant.tool({name:'buddy',look:'daily'},'恢复轮换');
            check(st.buddy===undefined,'daily restored');
            const secondLook=st.outfit;speak('再换一套');check(st.outfit!==secondLook,'interrupt look');
            speak('跳舞');await wait(()=>$('.checkIn .bandArt'));speak('停止跳舞');
            speak('记住，以后先举例再解释公式');check(StyleMemory.context().preferences.some(x=>x.includes('先举例')),'memory');
            speak('打开记忆设置');await wait(()=>$('#memTalk'));
            $('#memTalk').value='先讲一个旅行中的例子';$('#savePrefs').click();
            await wait(()=>panel.classList.contains('settingsView'));x();
            await save(true);
            check(Core.profile((await host('load')).state).styleMemory.items[0].text==='先讲一个旅行中的例子','memory persistence');
            speak('休息');await wait(()=>panel.open&&$('.musicRest'));
            const breakInput=$('#breakCommands input');
            breakInput.value='计时5分钟';breakInput.form.requestSubmit();
            check($('.lumoClock time')?.textContent==='05:00','break command');LumoAssistant.cancel();
            panel.close();Today.resume();
            speak('每天学习两小时');check(said().includes('确认'),'budget confirmation '+said());
            speak('好的');check(st.planSettings.core===120,'confirmed study budget');
            speak('还不想开始学习');check(CheckIn.active(),'false positive');
            speak('今天学什么');const offered=Today.currentAgenda().next||Today.currentAgenda().extra;
            speak('好的');await wait(()=>book.id===offered.bookId&&st.route==='book');
            Tutor.open(book.sections[0].id);
            const askInput=$('#tutor form input');askInput.value='今天学什么';askInput.form.requestSubmit();
            await wait(()=>$('#tutor .chatLog').textContent.includes('分钟'));
            const dismissTutor=async(expanded)=>{
              const dialog=$('#tutor'),face=dialog.querySelector('header .bear');
              if(expanded)dialog.querySelector('.wide').click();
              await new Promise(r=>setTimeout(r,320));
              const metrics=()=>{
                const style=getComputedStyle(face);
                return [style.width,style.height,dialog.offsetWidth,dialog.offsetHeight,dialog.querySelector('header').offsetHeight].join('/');
              };
              const before=metrics();
              check(before.startsWith('41px/41px/'),'initial tutor avatar '+before);
              dialog.querySelector('.fold').click();
              check(!$('#tutor')&&!$('#luma').classList.contains('asking'),'close restores floating face');
              if(dialog.isConnected){
                check(dialog.inert&&dialog.dataset.fold==='tutor','stale tutor surface');
                check(before===metrics(),'tutor resize at close '+before+' -> '+metrics());
                await new Promise(r=>requestAnimationFrame(r));
                if(dialog.isConnected)check(before===metrics(),'tutor resize mid fold '+before+' -> '+metrics());
              }
              await wait(()=>!dialog.isConnected);
            };
            await dismissTutor(false);
            Tutor.open(book.sections[0].id);
            await dismissTutor(true);
            if(!books.some(b=>b.id===fixture.id))books.push(fixture);st.units[fixture.id]=rec;
            MeetLuma.home();await wait(()=>CheckIn.active()&&$('#morning form'));
            speak('信息技术有哪些错题');check(said().includes('信息的表达'),'topic list '+said());
            speak('第一道我忘了');await wait(()=>st.route==='book'&&book.id===fixture.id&&$('#s-s'));
            if(window.previewConversation){
              MeetLuma.home();await wait(()=>CheckIn.active()&&$('#morning form'));
              $('#arrivalKeys').click();
              $('#arrivalPrompt').textContent='昨天我们看了路程和位移。还记得那张折返图吗？';
              Tutor.transcript('先复习物理《位移》，再学数学《函数》。现在开始吗？','先复习物理，再学数学');
              Tutor.transcript('你提到的是路程和位移。要回到讲义里看那张折返图吗？','我有点忘了上次那道题。');
              $('.firstWords h1').textContent='早上好，今天想从哪儿开始？';
              $('#statusPlan').textContent='下一步 · 物理 · 路程与位移';
              if($('#toast'))$('#toast').style.visibility='hidden';
              await settle();
            }
            return timings;
            """
            let passed: Any? = try await withCheckedThrowingContinuation { continuation in
                web.callAsyncJavaScript((ProcessInfo.processInfo.environment["LUMO_CHAT_PREVIEW"] == "1" ? "window.previewConversation=true;" : "") + test,arguments:[:],in:nil,in:.page){continuation.resume(with:$0)}
            }
            guard let timings=passed as? [Double],timings.count==15 else {throw LibraryError.damage}
            print("Switch ms, including synchronous layout, books/review/exam",timings.map{Int($0.rounded())})
            if let out=ProcessInfo.processInfo.environment["LUMA_TEST_PREVIEW"] {
                let image=try await web.takeSnapshot(configuration:nil)
                if let data=image.tiffRepresentation,let bitmap=NSBitmapImageRep(data:data){
                    try bitmap.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:out))
                }
            }
            try FileManager.default.removeItem(at:root)
            print("PASS assistant, timer, memory, outfit, dance, rest, live agenda, workspace switches, review filter, cancel, remove, restore, independent progress fields, save and reload, empty profile, onboarding, skip, reopen, import guide, artwork, class report, settings back navigation, 11 skill instructions")
            exit(0)
        } catch {
            print("FAIL",error,(error as NSError).userInfo)
            exit(1)
        }
    }
}
