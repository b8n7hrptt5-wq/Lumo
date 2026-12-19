import AppKit
import WebKit

@MainActor
func verifyRelease(_ web: WKWebView, root: URL) {
    Task { @MainActor in
        do {
            for key in ["plan","morning","ask","spoken-question","explain","review","written","variant","verifyVariant","lesson","classReport"] {
                _ = try StudySkills.instruction(key)
            }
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
            artist.click();if(rail)Sidebar.toggle();
            Courses.open();
            check(panel.querySelectorAll('[data-act^="deleteCourse:"]').length===2,'catalog removal');
            return timings;
            """
            let passed: Any? = try await withCheckedThrowingContinuation { continuation in
                web.callAsyncJavaScript(test,arguments:[:],in:nil,in:.page){continuation.resume(with:$0)}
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
            print("PASS workspace switches, review filter, cancel, remove, restore, independent progress fields, save and reload, empty profile, onboarding, skip, reopen, import guide, artwork, class report, settings back navigation, 11 skill instructions")
            exit(0)
        } catch {
            print("FAIL",error,(error as NSError).userInfo)
            exit(1)
        }
    }
}
