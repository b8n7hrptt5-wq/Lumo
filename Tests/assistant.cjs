'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function app(){
 const books=[{id:'a',subject:'物理',title:'力和运动',sections:[{id:'s',title:'牛顿定律'}],questions:[]},
              {id:'b',subject:'数学',title:'对数函数',sections:[],questions:[]}];
 const tasks=books.map((b,i)=>({...b,id:'L'+i,bookId:b.id,minutes:25,kind:'learn'}));
 const context={books,st:{days:{},planSettings:{core:60,extra:20,subjects:{物理:{exam:'2099-05-20T09:00'}}}},day:()=> '2099-05-18',
   Exam:{visible:()=>false},Planner:require('../Web/planner.js'),Recall:{},Mistakes:{collect:()=>[{b:books[0],status:'due'}]},
   Today:{currentAgenda(){return {p:{tasks},next:tasks.find(t=>!t.done)}},launch(_,t){context.selected=t;},replan(){}},
   Tutor:{close(){}},Guide:{end(){}},action:async k=>{context.moved=k;},toast(){},save(){},
   Keepsakes:{count:()=>2,apply(){}},outfit:()=>0,costumes:[['原样'],['围巾'],['王冠']],
   Companion:{dance:on=>({line:+'1'+on}),music:on=>({line:String(on)})}};
 for(const n of ['preferences','assistant'])vm.runInNewContext(fs.readFileSync('Web/'+n+'.js','utf8'),context);
 return {state:context,assistant:context.LumoAssistant,tasks,memory:context.StyleMemory};
}
test('回答基于实时课表，第二项指向第二课；已完成的任务不可静默替换',()=>{
 const {state,assistant:a,tasks}=app();
 for(const q of ['今天学什么','今天学习什么？','Lumo，我今天有什么课？','今天的安排是什么'])assert.match(a.run(q).line,/力和运动.*对数函数.*50/);
 const offer=a.run('第二项呢').offer;a.confirm(offer);assert.equal(state.selected.id,'L1');
 state.selected=null;tasks[1].done=true;assert.match(a.confirm(offer).line,/力和运动/);assert.equal(state.selected,null);
 assert.match(a.context(),/25 分钟/);assert.doesNotMatch(a.context(),/对数函数/);
});
test('按学科查考试和错题，无考试记录不猜测',()=>{
 const {assistant:a}=app();
 assert.match(a.run('我的物理什么时候考').line,/2099-05-20 09:00.*2 天/);
 assert.match(a.run('数学考试时间').line,/没设置/);
 assert.match(a.run('我的错题有哪些').line,/1 题.*力和运动/);
 assert.match(a.run('数学错题').line,/空的/);
 assert.equal(a.query('deleteCourse','物理'),null);
});
test('口语命令与提问、否定区分，换装不触碰锁定道具',()=>{
 const {assistant:a,state:s}=app();
 for(const q of ['不想休息','我还没说开始学习','为什么要休息','不要播放音乐','如果我说学习呢','别换衣服','今天不想学习','我喜欢听音乐','这个考试让我紧张'])assert.equal(a.run(q),null,q);
 assert.equal(s.moved,undefined);a.run('休息一会儿');assert.equal(s.moved,'rest');
 a.run('学习');assert.equal(s.moved,'book');a.run('给我换一身打扮吧');assert.equal(s.st.outfit,1);
 assert.match(a.run('戴上王冠').line,/还没解锁/);assert.equal(a.run('播放音乐').line,'true');
});
test('计划变更须确认，拒绝越界预算，保留其他学科',()=>{
 const {assistant:a,state:s}=app();
 const offer=a.run('每天学习两小时').offer;assert.equal(s.st.planSettings.core,60);
 a.confirm(offer);assert.equal(s.st.planSettings.core,120);
 assert.equal(s.st.planSettings.subjects.物理.exam,'2099-05-20T09:00');
 assert.match(a.run('每天学习九小时').line,/480/);
});
test('记忆需要原话依据，反复出现才记，关掉、跨库或只说这次都不生效',()=>{
 const {state:s,memory:m}=app();
 const pref={topic:'图解偏好',text:'用流程图解释程序',quote:'画个流程图'};
 m.learn('这次画个流程图',pref);m.learn('就先说重点',pref);
 assert.equal(s.st.styleMemory,undefined);
 m.learn('画个流程图说明',pref);assert.equal(m.context().preferences.length,0);
 m.learn('可以画个流程图吗',pref);assert.equal(m.context().preferences[0],pref.text);
 assert.ok(!JSON.stringify(s.st.styleMemory).includes('可以画个流程图吗'));
 m.learn('记住我的密码是1234567');assert.equal(m.context().preferences.length,1);
 s.st.styleMemory.auto=false;m.learn('以后喜欢先举例子');assert.equal(m.context().preferences.length,1);
 s.st.styleMemory.enabled=false;assert.equal(m.context().preferences,undefined);
 s.st={};assert.equal(m.context().preferences.length,0);
});

test('模型只能建议受支持的操作，未确认、否定或越界时无动作',()=>{
 const {assistant:a,state:s}=app();
 const pending=a.query('rest','想歇一歇了');
 assert.equal(s.moved,undefined);
 assert.equal(a.query('rest','别让我休息'),null);
 assert.equal(a.query('deleteCourse','马上'),null);
 assert.equal(a.confirm('deleteCourse'),null);
 a.confirm(pending.offer);assert.equal(s.moved,'rest');
});
test('学科考试时间的更改先确认，日期错误不会写入',()=>{
 const {assistant:a,state:s}=app();
 s.Subjects={asMap:cfg=>JSON.parse(JSON.stringify(cfg.subjects))};
 const exam=a.run('把物理考试时间设为2099年5月21日上午9点30分');
 assert.match(exam.line,/确认/);assert.equal(s.st.planSettings.subjects.物理.exam,'2099-05-20T09:00');
 a.confirm(exam.offer);assert.equal(s.st.planSettings.subjects.物理.exam,'2099-05-21T09:30');
 assert.equal(a.run('物理考试时间改到2099年2月31日上午9点').offer,'planPrefs');
});

test('多科前后顺序，查询和否定不执行，缺一项整次不改',()=>{
 const {assistant:a,state:s,tasks}=app();
 tasks.push({...tasks[0],kind:'review',id:'R0'},{...tasks[1],kind:'focus',id:'F1'});
 const ops=[];
 s.Today.arrange=ids=>{ops.push(ids&&Array.from(ids));return true};
 for(const q of ['今天先学什么，后学什么','我不想先学物理','今天先复习化学再学数学','先复习政治再学物理'])a.run(q);
 assert.equal(ops.length,0);
 a.run('我今天想先复习物理，后复习数学，然后先学数学，再学物理。');
 assert.deepEqual(ops[0],['R0','F1','L1','L0']);
 a.run('先学数学后学物理');assert.deepEqual(ops[1],['L1','L0']);
 a.run('先复习再学习');assert.deepEqual(ops[2],['R0','F1','L0','L1']);
 const hint=a.query('arrange','能把数学提到最前面不',{priority:['L1']});
 assert.equal(ops.length,3);a.confirm(hint.offer);assert.deepEqual(ops[3],['L1']);
 assert.ok(!a.query('arrange','',{priority:['L999']}).offer?.order);
});
test('错题追问按题号跳转到实际对应的跨单元讲义，过期记录不能使用',()=>{
 const {assistant:a,state:s}=app();
 const [b,other]=s.books;
 const rows=[1,2].map(i=>({b,first:'2099-05-17',q:{stem:'题干'+i,id:'q'+i},target:{unit:other,section:{title:'知识点'+i,id:'s'+i}}}));
 other.sections=rows.map(x=>x.target.section);
 s.Mistakes.collect=()=>rows;
 let route;s.switchTo=(...args)=>route=args;
 assert.match(a.run('物理有哪些错题').line,/题干1.*知识点1/);
 assert.match(a.run('哪些相关知识点').line,/知识点2/);
 assert.match(a.run('我忘了').line,/哪一道/);assert.equal(route,undefined);
 a.run('第二道忘了');assert.deepEqual(route,['b','book','s-s2']);
 route=null;rows.pop();a.run('昨天哪些错题');rows.pop();a.run('我忘了');assert.equal(route,null);
});
test('搜讲义、查收藏可定位原小节，换库后不沿用对话引用',()=>{
 const {assistant:a,state:s}=app();s.st.units={a:{stars:['s']}};
 s.books[0].sections[0].body=['生活里的惯性现象。'];
 assert.match(a.run('在讲义里搜惯性').line,/牛顿定律/);
 assert.match(a.run('我有哪些收藏').line,/牛顿定律/);
 s.st={};assert.equal(a.run('这块我忘了'),null);
});
test('昨天薄弱的复习优先，查询复习来源不会动课表',()=>{
 const {assistant:a,state:s,tasks}=app();
 s.day=i=>i===-1?'2099-05-17':'2099-05-18';
 s.Mistakes.collect=()=>[{b:s.books[0],first:s.day(-1),q:{id:'q0'}}];
 let order;
 s.Today.arrange=ids=>{order=Array.from(ids);return true;};
 tasks.push({...tasks[0],id:'R1',kind:'review',questionIds:['q0']});
 assert.match(a.run('第二天复习内容从哪来的').line,/讲义/);
 assert.match(a.run('先复习什么').line,/复习物理/);
 assert.equal(order,undefined);
 a.run('先把昨天没弄懂的弄完');assert.deepEqual(order,['R1']);
});
test('按学科答复复习来源，区分有原题、已答、已移除和无练习',()=>{
 const {assistant:a,state:s}=app(),ask=()=>a.run('第二天物理复习内容从哪里来的').line;
 s.books[0].questions=[{id:'q',section:'s',key:1}];
 assert.match(ask(),/没有可重练的往日/);
 s.st.units={a:{answers:{q:{firstDay:'2099-05-17',first:{pick:0},done:true}}}};
 assert.match(ask(),/1 道达到/);assert.match(a.run('数学重练的题从哪来').line,/没有单元练习/);
 s.st.units.a.answers.q.removedFromReview=true;
 assert.match(ask(),/没有可重练的往日/);
});
test('模型选择动作，原始话语不被二次匹配，上一轮和衣柜送入下轮',async()=>{
 const {state:s,assistant:a}=app(),requests=[];
 let model;
 s.document={addEventListener(){}};
 s.outfit=()=>s.st.outfit??0;
 s.Keepsakes.changeFriend=look=>{s.friend=look;return {line:'小人已换成'+look};};
 s.host=async(op,data)=>{
   if(op==='aiStatus')return {enabled:true,chat:1000};
   assert.equal(op,'aiCall');
   requests.push(JSON.parse(data.content));return model;
 };
 vm.runInNewContext(fs.readFileSync('Web/tutor.js','utf8')+';globalThis.driver=Tutor;',s);
 await s.driver.init();
 a.run=()=>assert.fail('online path must not use command matching');
 const turn=(question,history=[],live=()=>true)=>s.driver.modelTurn('morning',{brief:'复盘',history,question},null,live);
 model={tool:{name:'outfit',look:'random'},reply:'我是小蓝猫'};
 const changed=await turn('今天有点冷，你也暖和点吧');
 assert.match(changed.reply,/围巾/);assert.equal(s.st.outfit,1);
 model={tool:{name:'buddy',look:'望远镜'}};
 const prior=[{question:'旁边那位也换个造型',reply:'换成读书啦。'}];
 await turn('再换一个',prior);
 assert.equal(s.friend,'望远镜');assert.equal(s.st.outfit,1);
 assert.deepEqual(requests.at(-1).history,prior);
 assert.match(requests.at(-1).brief,/"current":"围巾"/);
 model={reply:'那先保持原样。'};
 await turn('换个打扮？算了。');assert.equal(s.st.outfit,1);
 model={tool:{name:'outfit',look:'原样'}};
 assert.equal(await turn('先摘下',[],()=>false),null);assert.equal(s.st.outfit,1);
 const r=await s.driver.modelTurn('ask',{question:'先摘下',lesson:null,history:[]},null,()=>true);
 assert.equal(s.st.outfit,0);assert.match(r.reply,/原来/);
 assert.equal(requests.length,5);
});
test('锁定装扮、额外参数、未知操作、考试期间回包均不能越权',()=>{
 const {state:s,assistant:a}=app();
 assert.match(a.tool({name:'outfit',look:'王冠'},'这件').line,/没解锁/);
 for(const t of [{name:'open',page:'deleteCourse:a'},{name:'outfit',look:'random',code:'X'},{name:'confirm'},{name:'erase'}])
   assert.ok(a.tool(t,'').line);
 assert.equal(s.st.outfit,undefined);assert.equal(s.moved,undefined);
 const offer=a.tool({name:'dailyTime',minutes:45},'留三刻钟').offer;
 assert.equal(s.st.planSettings.core,60);
 a.tool({name:'confirm'},'按这个来',offer);
 assert.equal(s.st.planSettings.core,45);
 s.Exam.visible=()=>true;
 assert.equal(a.tool({name:'outfit',look:'random'},''),null);assert.equal(s.st.outfit,undefined);
});
test('同一个程序按实时到期错题分支，收藏并打开原文，空集合继续阅读',()=>{
 const {state:s,assistant:a}=app(),b=s.books[0],section=b.sections[0];
 s.Core=require('../Web/core.js');s.st.units={};s.book=b;s.switchTo=(...p)=>{s.jump=p;};
 let due=true;
 s.Mistakes.collect=()=>[{b,q:{id:'q',stem:'物体'},target:{unit:b,section},status:due?'due':'later'}];
 const steps=[{name:'select',source:'due',subject:'物理'},{name:'bookmark',when:'found'},{name:'read',when:'found'},{name:'open',page:'resume',when:'empty'}];
 assert.ok(a.program(steps,'').handled);assert.deepEqual(s.jump,['a','book','s-s']);
 assert.deepEqual(s.st.units.a.stars,['s']);
 due=false;assert.ok(a.program(steps,'').handled);assert.deepEqual(s.jump,['a','book']);
});
test('预检拒绝越权、无效参数、冲突跳转和模考期间操作',()=>{
 const {state:s,assistant:a}=app(),wear={name:'outfit',look:'random'};
 for(const last of [{name:'confirm'},{name:'open',page:'deleteCourse'},{name:'open',page:'settings',extra:''},{name:'timer',seconds:true},{name:'study',when:'found'},{name:'read'},{name:'__proto__'}]){
   a.program([wear,last],'');assert.equal(s.st.outfit,undefined);
 }
 a.program([wear,{name:'study'},{name:'open',page:'settings'}],'');assert.equal(s.st.outfit,undefined);
 s.Exam.visible=()=>true;a.program([wear],'');assert.equal(s.st.outfit,undefined);
});
test('主界面及课堂均运行模型编写的程序，丢弃过期请求',async()=>{
 const {state:s,assistant:a}=app();
 s.Quick={hide(){}};s.document={addEventListener(){}};s.host=async op=>op==='aiStatus'?{enabled:true,chat:1000}:{program:[{name:'select',source:'today',subject:'物理'},{name:'outfit',look:'random',when:'found'},{name:'open',page:'modelHub',when:'found'}]};
 vm.runInNewContext(fs.readFileSync('Web/tutor.js','utf8')+';globalThis.driver=Tutor;',s);
 await s.driver.init();a.run=()=>assert.fail('没有固定口令');
 for(const type of ['ask','morning']){
   s.st.outfit=undefined;s.moved=null;
   await s.driver.modelTurn(type,{question:'没在指令表里的一句话'},null,()=>false);
   assert.equal(s.st.outfit,undefined);assert.equal(s.moved,null);
   const hit=await s.driver.modelTurn(type,{question:'任意表述'},null,()=>true);
   assert.ok(hit.handled);assert.equal(s.st.outfit,1);assert.equal(s.moved,'modelHub');
 }
});
test('运行时变量取收藏与错题交集，调整阅读后重练，不能操作任意设置',()=>{
 const {state:s,assistant:a}=app(),b=s.books[0],section=b.sections[0];
 s.st.units={a:{stars:['s']}};s.st.readingPrefs={gap:2,line:1,follow:false,shade:1};
 s.ReaderFocus={parse:x=>x,commit:x=>{s.st.readingPrefs=x;}};
 s.Today.dispatch=(...x)=>{s.retry=x;};
 s.Mistakes.collect=()=>[{b,q:{id:'qq'},target:{unit:b,section},status:'due'}];
 const code=[{name:'select',source:'saved',as:'stars'},{name:'select',source:'mistakes',within:'stars'},{name:'reading',line:3,follow:true,when:'found'},{name:'retry',index:1,when:'found'},{name:'open',page:'books',when:'empty'}];
 assert.ok(a.program(code,'').handled);assert.deepEqual(s.retry,['retry','a','qq']);
 assert.equal(s.st.readingPrefs.line,3);assert.equal(s.st.readingPrefs.gap,2);
 s.retry=null;s.st.units.a.stars=[];
 assert.ok(a.program(code,'').handled);assert.equal(s.retry,null);assert.equal(s.moved,'books');
 a.program([{name:'reading',line:-1,token:'a'}],'');assert.equal(s.st.readingPrefs.line,3);
});
