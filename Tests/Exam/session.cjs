'use strict';
// Only synthetic controls, virtual wall clock and JSON snapshots. No app, user files or real papers.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const code=readFileSync(require.resolve('../../Web/exam.js'),'utf8');
const E=require('../../Web/exam.js');
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const paper=(params={})=>({id:'control',raw:JSON.stringify({
  version:1,title:'空白控件测试',subject:'测试',source:'内存',minutes:1,questions:[
    {id:'first',stem:'1',type:'single',options:['A','B'],points:2,key:0,verified:true,evidence:'测试依据'},
    {id:'second',stem:'2',type:'text',points:3,rubric:'自评依据',verified:true,evidence:'测试依据'},
    {id:'pending',stem:'3',type:'text',points:4,key:'测试参考',verified:true,evidence:'测试依据'},
    {id:'unknown',stem:'4',type:'text'}
  ],...params
})});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const clone=v=>JSON.parse(JSON.stringify(v));
function session(file=paper(),snapshot={},now=1000){
  const st=clone(snapshot),events={},info={},clock={},count={},score={},grade={},mark={},tools={};
  let stored=clone(st),timer=null,saveHook;
  const bar={nextElementSibling:info,querySelector(s){
    if(s==='time'&&this.innerHTML.includes('examClock'))return clock;
    if(s==='#examScore')return score;
    return s==='#examCount'?count:null;
  }};
  const control={setAttribute(){},focus(){},scrollIntoView(){}};
  function pane(){
    return {isConnected:true,scrollHeight:1200,scrollWidth:700,clientHeight:300,clientWidth:350,
      scrollLeft:0,scrollTop:0,addEventListener(){},classList:{toggle(){}},querySelector:()=>({style:{}})};
  }
  const sheets=pane(),inputs=pane();
  const body={focus(){},addEventListener(){},querySelector(s){
    if(s==='.examSheets'||s==='.examInputs')return !this.innerHTML.includes('examSplit')?null:s==='.examSheets'?sheets:inputs;
    if(s==='.resultTools')return tools;
    if(s.endsWith('input[type=number]'))return grade;
    if(s.startsWith('[data-mark'))return mark;
    return control;
  }};
  const room={dataset:{},firstElementChild:bar,lastElementChild:body,
    addEventListener(key,fn){events[key]=fn;},setAttribute(){},
    showModal(){this.open=true;},close(){this.open=false;},remove(){this.open=false;}};
  const context={st,Date:class extends Date{static now(){return now;}},TextEncoder,atob,module:{},
    document:{body:{append(){}},createElement:()=>room},
    setInterval(fn){timer=fn;return fn;},clearInterval(fn){if(timer===fn)timer=null;},clearTimeout,
    save(){const next=clone(st);if(saveHook)return saveHook();stored=next;}
  };
  vm.runInNewContext(code,context);
  const api=context.module.exports;
  api.init(Array.isArray(file)?file:[file]);
  if(!api.visible())api.open(file.id);
  async function tap(exam){
    assert.ok((bar.innerHTML+body.innerHTML).includes('data-exam="'+exam+'"'),'missing '+exam);
    events.click({target:{closest:()=>({dataset:{exam}})}});
    await flush();
    assert.doesNotMatch(info.textContent||'',/操作未完成/);
  }
  return {api,st,bar,body,info,clock,count,score,grade,mark,sheets,inputs,tap,
    view:()=>room.dataset.view,current:()=>st.exams.attempts[0],
    time:t=>{now=t;},run:()=>timer?.(),snapshot:()=>stored,saveHook:fn=>{saveHook=fn;},
    esc:()=>events.cancel({preventDefault(){}}),
    type:(i,value)=>events.input({target:{dataset:{response:String(i)},value}})};
}

test('空卷可单击暂停并离开，跨日重开不掉秒，继续后仍为零作答',async()=>{
  const s=session();
  await s.tap('start');
  const a=s.current();
  assert.equal(s.view(),'writing');
  s.time(1357);s.body.scrollTop=218;s.esc();
  assert.equal(a.status,'running');assert.match(s.info.textContent,/暂停并离开/);
  await s.tap('leave');
  assert.equal(s.api.visible(),false);
  assert.equal(a.interrupted,true);assert.equal(a.left,59643);assert.equal(a.status,'paused');
  const next=session(paper(),s.snapshot(),86400000);
  assert.equal(next.view(),'paused');assert.doesNotMatch(next.body.innerHTML,/textarea|examQuestion/);
  await next.tap('resume');assert.equal(next.current().deadline,86459643);
  assert.equal(next.body.scrollTop,218);assert.deepEqual(clone(next.current().answers),{});
  assert.match(next.count.textContent,/已答 0 /);
});

test('分栏检查页保留漏答与标疑，暂退按原卷与输入区各自的位置恢复，不记录答案图',async()=>{
  const f=paper({pages:[{page:1,png}],answerPages:[{page:1,png}]}),s=session(f);
  await s.tap('start');await s.tap('larger');await s.tap('contrast');
  s.type(0,'0');s.type(1,'\n保留换行');s.type(2,'   ');await s.tap('flag:3');
  Object.assign(s.sheets,{scrollLeft:56,scrollTop:811});s.inputs.scrollTop=329;
  await s.tap('check');
  assert.equal(s.view(),'check');assert.match(s.body.innerHTML,/2 道未答，1 道标疑/);
  assert.match(s.body.innerHTML,/第 4 题 · 未答 · 标疑/);
  assert.doesNotMatch(s.body.innerHTML,/自评依据|examAnswers|examFeedback/);
  await s.tap('leave');assert.equal(s.api.visible(),false);
  assert.doesNotMatch(JSON.stringify(s.snapshot()),/自评依据|iVBOR/);
  const r=session(f,s.snapshot());await r.tap('resume');
  assert.deepEqual([r.sheets.scrollTop,r.sheets.scrollLeft,r.inputs.scrollTop],[811,56,329]);
  assert.deepEqual([r.current().scale,r.current().contrast],[125,true]);
  assert.match(r.body.innerHTML,/\n\n保留换行/);assert.equal(r.current().answers.first,0);
  await r.tap('check');await r.tap('locate:2');assert.equal(r.view(),'writing');
  await r.tap('pause');assert.equal(r.view(),'paused');
  await r.tap('back');assert.equal(r.api.visible(),false);
});

test('提交必须先检查。截止时刻的输入、暂停、检查返回和 Esc 都不能延长考试',async()=>{
  for(const op of ['input','leave','deadline','esc','return','submit','relaunch']){
    let s=session();
    await s.tap('start');assert.doesNotMatch(s.body.innerHTML+s.bar.innerHTML,/data-exam="submit"|examGrid/);
    s.time(60999);s.type(0,'0');s.type(1,'最后一条');
    if(['esc','return','submit','deadline'].includes(op))await s.tap('check');
    s.time(61000);
    if(op==='input')s.type(1,'超时');
    else if(op==='deadline')s.run();
    else if(op==='esc')s.esc();
    else if(op==='relaunch')s=session(paper(),s.snapshot(),92000);
    else await s.tap(op);
    assert.equal(s.view(),'result',op);
    assert.equal(s.current().timeout,true,op);
    assert.equal(s.current().ended,61000);
    assert.equal(s.current().answers.second,'最后一条');
    assert.equal(s.st.exams.attempts.length,1);
    assert.equal(s.current().interrupted,false);
    assert.match(s.bar.innerHTML,/已得 2 分 · 待评 7 分 · 1 题分值待核/);
  }
});

test('主观题有评分点可延后自评，缺规则、缺分值不猜测。零分自评仍标出来源',async()=>{
  const s=session();await s.tap('start');s.type(0,'0');await s.tap('check');await s.tap('submit');
  assert.match(s.body.innerHTML,/待自评/);assert.match(s.body.innerHTML,/纸上作答/);
  assert.match(s.body.innerHTML,/缺少可核对的给分规则/);
  assert.doesNotMatch(s.body.innerHTML,/grade:2|grade:3/);
  for(const n of [NaN,-1,0.001,1e-10,3.001]){
    s.grade.valueAsNumber=n;await s.tap('grade:1');assert.equal(s.current().assessed.second,undefined);
  }
  s.grade.valueAsNumber=0;await s.tap('grade:1');
  assert.match(s.score.textContent,/已得 2 分（含自评 0 分） · 待评 4 分/);
  const r=session(paper(),s.snapshot());await r.tap('history:0');
  assert.match(r.bar.innerHTML,/含自评 0 分/);
  r.grade.valueAsNumber=2.75;await r.tap('grade:1');
  assert.match(r.score.textContent,/已得 4.75 分（含自评 2.75 分） · 待评 4 分/);
});

test('暂退写盘失败仍停在暂停页；延迟完成的旧写入不能关闭继续作答的窗口',async()=>{
  const s=session();await s.tap('start');
  s.saveHook(()=>Promise.reject(Error('人工写入失败')));await s.tap('leave');
  assert.equal(s.view(),'paused');assert.ok(s.api.visible());assert.match(s.info.textContent,/未保存/);
  s.saveHook();await s.tap('resume');
  let resolve;
  s.saveHook(()=>new Promise(r=>{resolve=r;}));await s.tap('leave');s.saveHook();
  await s.tap('resume');resolve();await flush();
  assert.equal(s.view(),'writing');assert.ok(s.api.visible());
});

test('重开时缺少原卷仍显示倒计时，可暂停退出，找回原卷后才显示答案',async()=>{
  const s=session();await s.tap('start');s.type(0,'0');
  const other={...paper(),id:'different'};
  const missing=session(other,s.snapshot(),51000);
  assert.equal(missing.view(),'missing');
  assert.equal(missing.clock.textContent,'0:10');
  assert.match(missing.body.innerHTML,/<details.*确认交卷并保留作答/);
  assert.doesNotMatch(missing.body.innerHTML,/examFeedback|自评依据/);
  await missing.tap('pause');assert.equal(missing.api.visible(),false);
  const restored=session(paper(),missing.snapshot(),99000);
  assert.equal(restored.current().left,10000);assert.equal(restored.current().answers.first,0);
  const late=session(other,s.snapshot(),51000);late.time(61000);late.run();
  assert.equal(late.current().timeout,true);assert.equal(late.view(),'missing');
  assert.doesNotMatch(late.bar.innerHTML,/examClock/);
  assert.equal(late.current().answers.first,0);
});

test('原卷与标答分别校验页码，仍拒绝乱序题页和不足 0.01 分的分值',()=>{
  const pages=[{page:1,png},{page:2,png}];
  const questions=JSON.parse(paper().raw).questions.map((q,i)=>({...q,page:i<2?1:2}));
  const data={pages,answerPages:pages,questions};
  assert.equal(E.parse(paper(data)).split,false);
  questions[1].page=2;questions[2].page=1;assert.throws(()=>E.parse(paper(data)),/乱序/);
  questions[1].page=1;questions[2].page=2;questions[0].points=1e-11;
  assert.throws(()=>E.parse(paper(data)),/分值/);
});

test('切换试卷分别保留书面回答、标疑和时间，重开后先选卷；预览不建立记录或泄露标答',async()=>{
 const set=[paper({answerPages:[{page:1,png}]}),{...paper({title:'另一卷',pages:[{page:1,png}]}),id:'other'}];
 const s=session(set);
 await s.tap('preview:control');
 assert.equal(s.view(),'preview');assert.doesNotMatch(s.body.innerHTML,/textarea|data-response|参考答案|自评依据|iVBOR|examFeedback|data-exam="flag/);
 assert.equal(s.st.exams.attempts.length,0);
 await s.tap('list');await s.tap('prep:control');await s.tap('start');
 s.type(1,'第一卷保留的作答');await s.tap('flag:1');s.time(6000);await s.tap('switch');
 assert.equal(s.view(),'list');assert.equal(s.current().left,55000);
 await s.tap('preview:other');assert.match(s.body.innerHTML,/iVBOR/);
 await s.tap('prep:other');await s.tap('start');s.type(0,'1');s.time(21000);await s.tap('check');await s.tap('switch');
 assert.equal(s.current().left,45000);
 const r=session(set,s.snapshot(),900000);
 assert.equal(r.view(),'list');assert.equal(r.st.exams.attempts.length,2);
 await r.tap('preview:control');assert.doesNotMatch(r.body.innerHTML,/第一卷保留的作答|自评依据|examFeedback/);
 await r.tap('prep:control');assert.equal(r.view(),'paused');await r.tap('resume');
 const [b,a]=r.st.exams.attempts;
 assert.equal(a.deadline,955000);assert.equal(a.flags.second,true);assert.equal(a.answers.second,'第一卷保留的作答');
 assert.equal(b.status,'paused');assert.equal(b.left,45000);assert.equal(b.answers.first,1);
 await r.tap('check');await r.tap('submit');assert.equal(a.status,'submitted');await r.tap('list');await r.tap('draft:0');await r.tap('resume');
 assert.equal(b.deadline,945000);assert.equal(r.st.exams.attempts.length,2);
});
test('换卷写入失败停在暂停页，仍可接着做',async()=>{
 const s=session();await s.tap('start');s.type(1,'答案保留');
 s.saveHook(()=>Promise.reject(Error('模拟写入失败')));await s.tap('switch');
 assert.equal(s.view(),'paused');assert.match(s.info.textContent,/未保存/);
 s.saveHook();await s.tap('resume');assert.equal(s.current().answers.second,'答案保留');
});
test('暂停后可取消放弃，写入失败不丢草稿，确认放弃不交卷也不计分',async()=>{
 const s=session();
 await s.tap('start');s.type(1,'尚未完成');await s.tap('pause');
 const saved=clone(s.current());
 await s.tap('abandon');assert.equal(s.view(),'discard');await s.tap('cancelDiscard');
 assert.equal(s.view(),'paused');assert.deepEqual(clone(s.current()),saved);
 await s.tap('abandon');s.saveHook(()=>Promise.reject(Error('人工写入失败')));await s.tap('confirmDiscard');
 assert.deepEqual(clone(s.current()),saved);assert.match(s.info.textContent,/保留/);
 s.saveHook();await s.tap('abandon');await s.tap('confirmDiscard');
 assert.equal(s.view(),'list');assert.equal(s.snapshot().exams.attempts.length,0);
});

test('删除一次交卷，不删同卷的另一份交卷、暂停草稿和原卷；失败时恢复',async()=>{
 const file=paper(),a=E.start({id:file.id,minutes:1,title:'合成卷',subject:'测试'},1000);
 const seed={exams:{attempts:[{...a,status:'submitted',ended:2000},{...a,status:'paused',left:40000},{...a,status:'submitted',ended:6000}],later:[]}};
 const s=session([file],seed);
 await s.tap('history:2');const displayed=clone(s.st);await s.tap('erase');await s.tap('keepAttempt');
 assert.deepEqual(clone(s.st),displayed);
 await s.tap('history:2');await s.tap('erase');s.saveHook(()=>Promise.reject(Error('write failed')));
 await s.tap('eraseAttempt');assert.deepEqual(clone(s.st),displayed);
 s.saveHook(null);await s.tap('eraseAttempt');
 assert.deepEqual(s.snapshot().exams.attempts,seed.exams.attempts.slice(0,2));
 const r=session([file],s.snapshot());await r.tap('preview:control');await r.tap('list');await r.tap('draft:1');assert.equal(r.view(),'paused');
});
