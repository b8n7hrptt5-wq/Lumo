'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const safe = v => String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const rich = value => Formula.render(String(value??''));
let vaultSession;
const host = (op,body={})=>window.webkit.messageHandlers.luma.postMessage(vaultSession?{op,...body,vaultSession}:{op,...body});
const glassColors=()=>{
  const css=getComputedStyle(document.documentElement);
  return {accent:css.getPropertyValue('--scarf').trim(),link:css.getPropertyValue('--blue').trim()};
};
const paths={
 graph:'M8 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M16 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 7l8-2M7 9l5 6M18 8l-4 7',composePaper:'M19 10V7L14 2H4V22H11M14 2V7H19M8 11H13M8 15H10M17 13V21M13 17H21',calendar:'M4 5H20V21H4ZM4 10H20M8 3V7M16 3V7M9 15H11',clock:'M12 4A9 9 0 1 1 11.99 4M12 8V13L15 15M10 1H14',
 cards:'M5 7H21V20H5ZM2 16V4H17M10 12H16M10 15H14',
 bookmark:'M5.5 4Q5.5 2.5 7 2.5H17Q18.5 2.5 18.5 4V21L12 16.5L5.5 21Z',
 next:'M9 5L16 12L9 19', info:'M12 2.5a9.5 9.5 0 1 1-.01 0M12 11V17M12 7.5V8',flag:'M5 21V4Q9 2 13 4T21 4V14Q17 16 13 14T5 14',
 sheet:'M5 3H15L20 8V21H5ZM15 3V8H20M9 12H16M9 16H14',
 expand:'M4 10V4H10M14 20H20V14M4 4L10 10M14 14L20 20',
 shrink:'M10 4V10H4M20 14H14V20M4 4L10 10M14 14L20 20',
 stop:'M6 5H18Q19 5 19 6V18Q19 19 18 19H6Q5 19 5 18V6Q5 5 6 5Z',
 play:'M6 4L20 12L6 20Z',pause:'M8 5V19M16 5V19',
 outline:'M4 6H4.4M4 12H4.4M4 18H4.4M9 6H21M9 12H21M9 18H21',
 type:'M2 19L6.5 8L11 19M4 15H9M10 19L16 4L22 19M12 14H20',
 book:'M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21',
 home:'M3 10L12 3L21 10V21H3Z',review:'M3 10A9 9 0 1 1 5 18M3 4V10H9',
 history:'M4 20V12H8V20ZM11 20V4H15V20ZM18 20V8H22V20Z',
 star:'M12 3L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z',
 settings:'M3 7H7M11 7H21M3 17H14M18 17H21M7 4H11V10H7ZM14 14H18V20H14Z',
 library:'M3 8L12 3L21 8L12 13ZM3 12L12 17L21 12M3 16L12 21L21 16',
 read:'M5 4H19M12 4V20M8 20H16',pencil:'M3 21L4 16L17 3L21 7L8 20ZM14 6L18 10',
 mark:'M3 19L7 15L10 18L6 21H3ZM6 13L18 2L22 7L12 18Z',laser:'M5 21L15 11L11 7L1 17ZM17 6L21 2M18 10H22M13 4V1',
 erase:'M3 15L15 3L22 10L11 21H9ZM7 11L14 18M11 21H22',undo:'M9 4L3 10L9 16M3 10H14Q22 10 20 20',redo:'M15 4L21 10L15 16M21 10H10Q2 10 4 20',
 close:'M6 6L18 18M6 18L18 6',speaker:'M3 9H7L13 4V20L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19'
};
function icon(name){
  if(name==='lumaFace')return '<svg class="shape" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="13" r="9"/><path d="M8 10l-.7 1.7m7.3-1.7-.7 1.7M9 16q5-1 3-3c-2 0-2 4 3 2"/><path d="M18 4l1-2m1 4 2-1.5" stroke="#609afa" stroke-width="2"/></svg>';
  return `<svg class="shape" width="21" height="21" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
const page=$('#scroll'),floating=$('#floating'),panel=$('#panel');
let books=[], st,book,u,focusQ,saveTimer,toastTimer,scrollTimer;
let day=(offset=0)=>{
  let d=new Date();d.setDate(d.getDate()+offset);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};
const act=(key,label,css='')=>`<button class="${css}" data-act="${key}">${label}</button>`;
const row=(key,title,note='',img='')=>act(key,(img?icon(img):'')+`<span>${safe(title)}<small>${safe(note)}</small></span>`,'row');
const reader=()=>st.route==='book'||st.route==='quiz';
function toast(message){
  const el=$('#toast');el.textContent=message;el.className='show';delete el.dataset.readingTip;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',2600);
}
function warning(message){$('#error').textContent=message;$('#error').hidden=false;}
function save(immediate=false){
  clearTimeout(saveTimer);
  if(!immediate){saveTimer=setTimeout(()=>save(true),120);return;}
  const json=JSON.stringify(st);
  if(save.inFlight?.json===json&&save.inFlight.session===vaultSession)return save.inFlight.promise;
  const lastSave=host('save',{json});
  save.inFlight={json,session:vaultSession,promise:lastSave};
  const latest=()=>save.inFlight?.promise===lastSave;
  lastSave.then(()=>{
    if(!latest())return;
    save.inFlight=null;$('#error').hidden=true;
  },e=>{
    if(!latest())return;
    save.inFlight=null;warning('进度未保存 · '+(e?.message||e));
  });
  return lastSave;
}
function chrome(){
  const title=reader()?book.subject+'   /   '+(st.route==='quiz'?'单元练习':book.title):'Lumo';
  host('chrome',{title,zoom:st.zoom,reader:reader()});
}
// Body sections and quiz questions are vertically ordered even when answers are open.
function visibleBlock(top){
  const groups=page.querySelectorAll('article > :is(header,section,figure)');
  let lo=0,hi=groups.length;
  while(lo<hi){
    const i=(lo+hi)>>1;
    if(groups[i].getBoundingClientRect().bottom<=top)lo=i+1;
    else hi=i;
  }
  for(let i=lo;i<groups.length;i++){
    const group=groups[i];
    if(group.hasAttribute('data-block'))return group;
    for(const n of group.querySelectorAll('[data-block]')){
      if(n.getBoundingClientRect().bottom>top)return n;
    }
  }
  return null;
}
function snapshot(){
  if(!u || !reader() || !$('article'))return;
  u.route=st.route;
  const top=page.getBoundingClientRect().top;
  const b=visibleBlock(top);
  // When reopening with answers folded, return to the owning question.
  const owner=b?.closest('.explanation')?.closest('.question')?.querySelector('[data-block]');
  u.positions[st.route]={id:(owner||b)?.dataset.block,dy:owner?24:b?b.getBoundingClientRect().top-top:0,y:page.scrollTop,x:page.scrollLeft,
    section:st.route==='book'?b?.closest('section.sc')?.id.slice(2):undefined,
    focus:st.route==='quiz'?book.questions[focusQ]?.id:undefined,
    atEnd:page.scrollTop>0 && page.scrollHeight-page.clientHeight-page.scrollTop<4};
}
function restore(){
  const pos=u.positions[st.route]||{};
  page.scrollLeft=pos.x??0;
  let b=$$('[data-block]').find(el=>el.dataset.block===pos.id);
  if(b&&!b.getClientRects().length)b=b.closest('.explain')||null;
  page.scrollTop=pos.atEnd?page.scrollHeight:pos.y===0?0:b?page.scrollTop+b.getBoundingClientRect().top-page.getBoundingClientRect().top-pos.dy:pos.y||0;
  progress();
}
function progress(){
  const ratio=reader()?page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight):0;
  const percent=Math.min(100,Math.max(0,ratio*100));
  $('#line').style.width=percent+'%';
  if($('#sidebar'))$('#line').style.setProperty('--progress',percent/100);
  globalThis.ReaderFocus?.position(percent);
}
page.addEventListener('scroll',()=>{
  progress();clearTimeout(scrollTimer);
  if(reader())scrollTimer=setTimeout(()=>{snapshot();save();},130);
});
function zoom(v){
  if(!reader()||!Number.isFinite(v)||v<=0)return;
  const percent=Math.min(210,Math.max(65,Math.round(v)));
  if(st.zoom===percent)return;
  Drawing.end();
  snapshot();
  const top=page.getBoundingClientRect().top;
  const anchor=$$('[data-block],.explainBar').find(el=>el.getBoundingClientRect().bottom>top);
  const before=anchor?.getBoundingClientRect();
  const ratio=before?.height?Math.max(0,(top-before.top)/before.height):0;
  const x=page.scrollLeft, y=page.scrollTop;
  const sentence=globalThis.ReadingLab?.spot();
  st.zoom=percent;
  $('article').style.zoom=st.zoom+'%';
  Drawing.paint();
  if(anchor && y>0){
    const now=anchor.getBoundingClientRect();
    page.scrollTop+=now.top+(ratio?now.height*ratio-top:-before.top);
  }
  page.scrollLeft=x;
  globalThis.ReadingLab?.layout(sentence);
  globalThis.ReadingLab?.restoreSpot(sentence);
  progress();snapshot();chrome();if(st.route==='book')Marks.mount();save();
}
function show(contents,nav=false){
  globalThis.LumaMotion?.finish();
  if(Exam.visible())return;
  Today.clearRun();Tutor.blur();Memo.close();
  if(typeof CloudVoice!=="undefined")CloudVoice.stopSample();
  const prior=Panels.parentTab();
  Archives.close();Navigation.hide();
  globalThis.Surfaces?.replace(nav);
  panel.className=nav?'nav':'';
  panel.innerHTML=(nav?'':`<button class="close" aria-label="关闭" data-act="close">${icon('close')}</button>`)+contents;
  if(globalThis.Workspace)Workspace.present(panel,nav);else if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  if(prior&&!nav&&panel.dataset.place==='settings')Panels.backToSettings(prior);
}
let examFilesReady=false,waitingForPapers=false,loadingPapers;
async function exams(requested){
  if(Exam.visible())return;
  Drawing.end();snapshot();
  if(!examFilesReady){
    const resume=st.exams?.attempts?.some(a=>a&&a.status==='running');
    if(!resume)show('<div class="paperLoading"><h2>试卷中心</h2><p role="status">正在读取试卷…</p></div>');
    const owner=panel.querySelector('.paperLoading');
    waitingForPapers=!!resume;
    loadingPapers??=host('examList').then(files=>{Exam.init(files);examFilesReady=true;})
      .finally(()=>{waitingForPapers=false;loadingPapers=null;});
    try{await loadingPapers;}
    catch(error){if(resume||owner?.isConnected&&panel.open)throw error;return;}
    if(!resume&&(!owner?.isConnected||!panel.open))return;
  }
  if(!Exam.visible())Exam.open(requested);
}
function draftTask(){
  const el=$('#draftTask');if(!el||(!panel.open&&!el.closest('#sidebar')))return;
  const state=Drafts.status?.();el.hidden=!state;
  if(!state)return;
  const done=state.done||0,total=state.total||0;
  const title=state.error?'讲义生成已暂停':state.phase==='stopping'?'准备停止':state.running?'正在生成讲义':state.phase==='review'?'核对讲义':'继续备课';
  if(!el.querySelector('progress'))el.innerHTML=act('draftOpen','<span><b></b><small></small></span>','row')+
      '<progress aria-label="讲义生成进度"></progress>'+act('draftStop','停止后续生成','link');
  el.querySelector('b').textContent=title;
  el.querySelector('small').textContent=(total?done+' / '+total+' 节　':'')+state.title;
  const p=el.querySelector('progress');p.max=Math.max(1,total);p.value=done;p.hidden=!total;
  el.querySelector('[data-act=draftStop]').hidden=!state.running||state.phase==='stopping';
}
window.addEventListener('luma-drafts',()=>{draftTask();Navigation.update();});
function nav(keyboard=false){
  if(globalThis.Workspace?.current()){
    if(Sidebar.toggle(keyboard))return;
    Workspace.dismiss();
  }else if(panel.open){panel.close();return;}
  Tutor.close();
  if(panel.classList.contains('nav'))panel.replaceChildren();
  if(Sidebar.toggle(keyboard))return;
  show(row('vaults',Vaults.title(),'切换课程库　⌘K','library')+'<hr><div id="draftTask" hidden></div>'+Sidebar.entries()+'<hr>'+
    row('stars','收藏','','star')+row('library','资料库','','library')+row('settings','设置','','settings'),true);
  draftTask();Navigation.start();
}
function start(){
  if(globalThis.MeetLuma?.active())return;
  if(book)return Today.opening();
  if(globalThis.CheckIn?.active())return CheckIn.mount({});
  page.innerHTML='<div class="welcome"><div class="intro conversation">'+mascot()+'<small>'+safe(Vaults.title())+'</small><h1>'+safe(MeetLuma.greeting())+'</h1><p>打开资料，直接阅读、标注和收藏。</p>'+act('import','打开资料','primary')+act('agentHelp','用 AI 智能体制作课程','link')+act('vaults','切换课程库','link')+'</div></div>';
}
const pythonTrace=Core.trace();
function model(id,type){
  if(type==='refs'){
    const picker=(key,title,options)=>`<label>${title} <select name="${key}">${options.map(v=>`<option>${v}</option>`).join('')}</select></label>`;
    return `<div class="model refs" data-block="m-${id}" data-model="${id}">
      <div class="refTop"><h3>复制公式</h3><small>演示数据 · D 列已填入各行小计</small></div>
      <div class="refOptions">${picker('from','起始格',['D2','D3','D4'])} → ${picker('to','复制到',['D2','D3','D4','E2','E3','E4'])}
        <button class="link" data-reset>复位</button></div>
      <div class="refOptions">
        <label><input type="checkbox" name="lockCol"> 锁定第一项的列</label>
        <label><input type="checkbox" name="lockRow"> 锁定第一项的行</label>
        <label><input type="checkbox" name="discount"> 乘固定折扣 $H$1</label></div>
      <div class="refSheet"><table aria-label="演示表格，点击 D 或 E 列的数字格选目标"><thead><tr><th></th><th>B</th><th>C</th><th>D</th><th>E</th><th>…</th><th>H</th></tr></thead>
      <tbody><tr><th>1</th><td>单价</td><td>数量</td><td>小计</td><td>试算</td><td>…</td><td data-cell="H1"></td></tr>
      ${[2,3,4].map(row=>`<tr><th>${row}</th><td data-cell="B${row}"></td><td data-cell="C${row}"></td>
        <td><button data-cell="D${row}"></button></td><td><button data-cell="E${row}"></button></td><td>…</td><td></td></tr>`).join('')}</tbody></table></div>
      <div class="refReadout" role="status" aria-atomic="true"><div></div><div></div><small></small></div>
    </div>`;
  }

  if(type==='trace')return `<div class="model trace" data-block="m-${id}" data-model="${id}">
    <div><h3>跟着循环算一遍</h3><small>固定示例 · 仅演示，不能运行自定义代码</small>
      <div class="traceCode">${pythonTrace.lines.map((code,i)=>`<div data-line="${i+1}"><small aria-hidden="true">${i+1}</small><code>${safe(code)}</code></div>`).join('')}</div>
      <div class="controls"><button data-dir="-1">←　上一步</button><button data-dir="1">下一步　→</button><button data-dir="0">复位</button></div>
    </div>
    <div class="traceState" role="status" aria-atomic="true">
      <small class="traceIndex"></small>
      <dl><div><dt>i</dt><dd data-var="i"></dd></div><div><dt>s</dt><dd data-var="s"></dd></div><div><dt>输出</dt><dd data-var="output"></dd></div></dl>
      <p></p>
    </div>
  </div>`;

  if(type==='motion') return `<div class="model motion" data-block="m-${id}" data-model="${id}">
    <svg viewBox="0 0 420 210" class="vessel" role="img" aria-label="从零出发向右走六米再折返，虚线表示位移">
      <g fill="currentColor" text-anchor="middle" font-size="14">
        <text x="120" y="32">起点</text><text x="360" y="32">折返点</text>
        <path d="M120 46V170M360 46V170" stroke="currentColor" opacity=".25" stroke-dasharray="3 4"/>
        <path d="M25 107H388l-6 -4m6 4l-6 4" stroke="currentColor" fill="none"/>
        ${Array.from({length:9},(_,i)=>`<path d="M${40+i*40} 102v5" stroke="currentColor"/><text x="${40+i*40}" y="128">${i-2}</text>`).join('')}
        <text x="400" y="128">m</text>
        <path class="outbound" d="M120 55H360" fill="none" stroke="var(--blue)" stroke-width="4" stroke-linecap="round"/>
        <path class="backtrack" stroke="var(--blue)" fill="none" stroke-width="4" stroke-linejoin="round"/>
        <circle class="point" r="6" cy="78" fill="var(--blue)" stroke="var(--paper)" stroke-width="2"/>
        <path class="displacement" stroke="currentColor" stroke-width="2" stroke-dasharray="6 4"/>
        <path class="tip" fill="currentColor"/>
        <text x="210" y="192">蓝线是经过的路线　虚线是位移</text>
      </g>
    </svg>
    <div><label>折返后向左走了　<b></b><input type="range" min="0" max="8" step="1" aria-label="向左折返的距离（米）"></label>
    <p aria-live="polite" class="result"></p><div class="controls"><button type="button" data-walk>播放折返</button><button data-distance="0">未折返</button><button data-distance="6">回到起点</button><button data-distance="2">复位</button></div></div>
  </div>`;
  if(type==='levels') return `<div class="model levels" data-block="m-${id}" data-model="${id}">
    <div><h3>同一个数字，能读出几层意思？</h3><p>沿着记录、事实、规律和应用的顺序，比较每一步增加了什么。</p>
    <div class="controls"><button data-dir="-1">←　上一步</button><button data-dir="1">下一步　→</button><button data-dir="0">复位</button></div></div>
    <div class="stages"><div class="hrow">${['数据','信息','知识','智慧'].map((x,i)=>`<button data-stage="${i}">${x}</button>`).join('')}</div><div aria-live="polite" class="step"></div></div>
  </div>`;

  return `<div class="model" data-block="m-${id}" data-model="${id}">
    <div><svg class="vessel" role="img" aria-label="氧气和臭氧的粒子示意图" viewBox="0 0 400 195">
    <defs><radialGradient id="ball-${id}" cx=".34" cy=".26" r=".79"><stop stop-color="#ffdfcf"/><stop offset=".52" stop-color="#f69180"/><stop offset="1" stop-color="#bc4643"/></radialGradient></defs>
    <g class="particles"></g></svg>
    <div class="controls"><button data-model-action="play">▷　粒子运动</button><button data-model-action="step">单步</button><button data-model-action="reset">↺　复位</button></div></div>
    <div><h3>氧气和臭氧</h3><p>每个红球代表一个氧原子。两个相连是 O₂，三个相连是 O₃。</p>
    <label>样品中的臭氧分子数　<b></b><input type="range" min="0" max="6" step="1"></label>
    <small class="counts"></small><p class="result" aria-live="polite"></p></div></div>`;
}
function fillModel(el,record=u,persist=save){
  const id=el.dataset.model;
  if(el.classList.contains('refs')){
    function draw(options){
      const {cells,source,target,options:state}=Core.refs(options);
      record.models[id]=state;
      el.querySelectorAll('[name]').forEach(field=>field[field.type==='checkbox'?'checked':'value']=state[field.name]);
      el.querySelectorAll('[data-cell]').forEach(field=>{
        const address=field.dataset.cell;
        field.textContent=cells[address]??'';
        field.classList.toggle('origin',address===source.address);
        field.classList.toggle('destination',address===target.address);
        if(field.tagName==='BUTTON'){
          field.setAttribute('aria-label','复制到 '+address+(field.textContent?'，当前为 '+field.textContent:''));
          field.setAttribute('aria-pressed',address===target.address);
        }
      });
      const lines=el.querySelectorAll('.refReadout div');
      for(const [i,item] of [source,target].entries()){
        lines[i].textContent=item.address+'　'+item.formula+'　→　'+item.factors.join(' × ')+' = '+item.value;
      }
      const same=state.from===state.to;
      lines[1].hidden=same;
      el.querySelector('.refReadout small').textContent=same?'起始格和目标格相同。点 D 或 E 列中的其他格子试试。':
        state.to[0]==='E'?'向右复制后，第二项改读 D 列的小计。试算结果不再表示单价乘数量。':
        (state.lockRow?'第一项的行号已锁定，第二项的行号仍随目标行变化。':'两项的行号都跟着目标行变化。')+(state.discount?' 折扣始终取 H1。':'');
    }
    el.stop=()=>{};
    el.onchange=e=>{
      const field=e.target;
      draw({...record.models[id],[field.name]:field.type==='checkbox'?field.checked:field.value});
      persist();
    };
    el.onclick=e=>{
      if(e.target.matches('[data-reset]'))draw({});
      else if(e.target.matches('button[data-cell]'))draw({...record.models[id],to:e.target.dataset.cell});
      else return;
      persist();
    };
    draw(record.models[id]);return;
  }
  if(el.classList.contains('trace')){
    const frames=pythonTrace.frames;
    const m=record.models[id]??={i:0};
    function draw(index){
      m.i=Number.isInteger(index)?Math.max(0,Math.min(index,frames.length-1)):0;
      const frame=frames[m.i];
      el.querySelectorAll('[data-line]').forEach(line=>{
        if(Number(line.dataset.line)===frame.line)line.setAttribute('aria-current','step');
        else line.removeAttribute('aria-current');
      });
      el.querySelector('.traceIndex').textContent=`第 ${m.i+1} / ${frames.length} 步　·　第 ${frame.line} 行执行后`;
      el.querySelectorAll('dd').forEach(field=>field.textContent=frame[field.dataset.var]??'—');
      el.querySelector('p').textContent=frame.note;
      el.querySelector('[data-dir="-1"]').disabled=m.i===0;
      el.querySelector('[data-dir="1"]').disabled=m.i===frames.length-1;
    }
    el.stop=()=>{};
    el.onclick=e=>{
      const dir=e.target.dataset.dir;
      if(dir===undefined)return;
      draw(dir==='0'?0:m.i+Number(dir));
      persist();
    };
    draw(m.i);
    return;
  }
  if(el.classList.contains('motion')){
    const m=record.models[id]??={back:2};
    const field=el.querySelector('input');
    function draw(back){
      field.value=back;m.back=Number(field.value);
      const dx=6-m.back,x=120+40*dx;
      el.querySelector('b').textContent=m.back+' m';
      el.querySelector('.backtrack').setAttribute('d',m.back?`M360 55V78H${x}`:'');
      el.querySelector('.point').setAttribute('cx',x);
      el.querySelector('.point').setAttribute('cy',m.back?78:55);
      el.querySelector('.displacement').setAttribute('d',`M120 154H${x}`);
      el.querySelector('.tip').setAttribute('d',dx?`M${x} 154l${-10*Math.sign(dx)} -5v10Z`:'');
      el.querySelector('.result').innerHTML=`路程　6 + ${m.back} = ${6+m.back} m<br>位移　6 − ${m.back} = ${dx>0?'+':''}${dx} m`;
    }
    const play=el.querySelector('[data-walk]'),out=el.querySelector('.outbound');
    const point=el.querySelector('.point'),back=el.querySelector('.backtrack'),arrow=el.querySelector('.displacement'),tip=el.querySelector('.tip');
    const result=el.querySelector('.result'),stepped=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame=0,distance=0,last=0;
    function stop(){
      cancelAnimationFrame(frame);frame=0;last=0;
      play.textContent=stepped?'前进一米':distance?'继续':'播放动画';
      result.setAttribute('aria-live','polite');
    }
    el.stop=()=>{distance=0;stop();out.setAttribute('d','M120 55H360');draw(m.back)};
    function tick(now){
      if(!el.isConnected||document.hidden)return el.stop();
      distance+=stepped?1:Math.min(70,last?now-last:0)/450;last=now;
      if(distance>=6+m.back)return el.stop();
      const dx=distance<=6?distance:12-distance,x=120+40*dx;
      out.setAttribute('d','M120 55H'+Math.min(360,120+40*distance));
      back.setAttribute('d',distance>6?'M360 55V78H'+x:'');
      point.setAttribute('cx',x);point.setAttribute('cy',distance>6?78:55);
      arrow.setAttribute('d','M120 154H'+x);
      tip.setAttribute('d',Math.abs(dx)>.05?'M'+x+' 154l'+(-10*Math.sign(dx))+' -5v10Z':'');
      const label='路程　'+distance.toFixed(1)+' m<br>位移　'+(dx>=.05?'+':'')+(Math.abs(dx)<.05?0:dx).toFixed(1)+' m';
      if(result.innerHTML!==label)result.innerHTML=label;
      if(!stepped)frame=requestAnimationFrame(tick);
    }
    stop();
    el.oninput=()=>{const value=field.value;el.stop();draw(value);persist();};
    el.onclick=e=>{
      if(e.target===play){
        if(frame)return stop();
        if(stepped)return tick(0);
        result.setAttribute('aria-live','off');play.textContent='暂停';frame=requestAnimationFrame(tick);return;
      }
      if(e.target.hasAttribute('data-distance')){el.stop();draw(e.target.dataset.distance);persist();}
    };
    draw(m.back);return;
  }
  if(el.classList.contains('levels')){
    const m=record.models[id]??={i:0};
    const items=[['26','只留下数字，无法判断是座位号、温度还是人数。'],['今天图书馆有 26 个空座','补上地点、时间和对象，数字表达了一件具体的事。'],['可用座位数 = 开放座位数 − 已占座位数','这条计算规则同样适用于其他日期和不同的阅览室。'],['为小组选择自习室','结合实时余座、人数和到达时间，比较可行方案，再决定去哪里。']];
    function update(){
      el.querySelectorAll('[data-stage]').forEach((b,i)=>b.setAttribute('aria-pressed',i===m.i));
      el.querySelector('[data-dir="-1"]').disabled=m.i===0;
      el.querySelector('[data-dir="1"]').disabled=m.i===3;
      el.querySelector('.step').innerHTML=`<div><b>${items[m.i][0]}</b><p>${items[m.i][1]}</p></div>`;
    }
    el.stop=()=>{};
    el.onclick=e=>{
      const d=e.target.dataset;
      if(d.stage!==undefined)m.i=Number(d.stage);
      else if(d.dir!==undefined)m.i=d.dir==='0'?0:m.i+Number(d.dir);
      else return;
      update();persist();
    };
    update();return;
  }
  const m=record.models[id]??={n:2,t:0};
  const groups=el.querySelector('.particles');
  function draw(){
    const input=el.querySelector('input');input.value=m.n;
    el.querySelector('b').textContent=m.n;
    el.querySelector('.counts').textContent=`O₂ × ${6-m.n}　　O₃ × ${m.n}　　示意，非实际比例`;
    el.querySelector('.result').textContent=Core.oxygen(m.n);
    groups.innerHTML=Array.from({length:6},(_,i)=>
      `<g>${(i<m.n?[[-20,5],[0,-8],[20,5]]:[[-12,0],[12,0]]).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="13" fill="url(#ball-${id})"/>`).join('')}</g>`).join('');
    position();
  }
  function position(){
    Array.from(groups.children).forEach((g,i)=>{
      const phase=i*12.23+m.t*(.7+i*.13);
      const x=63+136*(i%3)+Math.sin(phase+i)*19,y=49+96*Math.floor(i/3)+Math.cos(phase)*12;
      g.setAttribute('transform',`translate(${x} ${y}) rotate(${Math.sin(phase*1.3)*44})`);
    });
  }
  const play=el.querySelector('button');
  let running=false,last=0,frameID;
  function pause(){cancelAnimationFrame(frameID);running=false;play.textContent='▷　粒子运动';persist();}
  function frame(time){
    if(!el.isConnected||!running)return;
    m.t+=Math.min(50,time-last)/1000;last=time;position();
    frameID=requestAnimationFrame(frame);
  }
  el.stop=pause;
  el.oninput=e=>{m.n=Number(e.target.value);draw();persist();};
  el.onclick=e=>{
    switch(e.target.dataset.modelAction){
      case 'play':
        if(running){pause();return;}
        running=true;play.textContent='Ⅱ　暂停';last=performance.now();frameID=requestAnimationFrame(frame);break;
      case 'step':pause();m.t+=.4;position();break;
      case 'reset':pause();m.t=0;m.n=2;draw();break;
    }
  };
  draw();
}
function paragraphs(list=[],id){
  const line=(p,i)=>p.startsWith('### ')?`<h3 data-block="${id}-${i}" class="sub">${safe(p.slice(4))}</h3>`:
    `<p class="prose" data-block="${id}-${i}">${rich(p.replace(/^- /,'•　'))}</p>`;
  // Preserve original paragraph indices so existing ink still belongs to the same text.
  let out='',inExample=false;
  for(let i=0;i<list.length;i++){
    const p=list[i];
    if(p.startsWith('### '))inExample=p.includes('例题');
    if(/^\*\*(本机资料)?例题/.test(p))inExample=true;
    if(inExample && /^\*\*(讲解|答案|解析|答案与解析)\*\*[：:]?\s*$/.test(p) && i+1<list.length){
      let end=i+1,body='';
      while(end<list.length && !/^### |^\*\*(本机资料)?例题/.test(list[end])){
        body+=line(list[end],end);end++;
      }
      if(body){
        out+=Answers.markup('eg-'+id+'-'+i,body);
        i=end-1;inExample=false;continue;
      }
    }
    out+=line(p,i);
  }
  return out;
}
function table(rows,id){
  if(!rows)return '';
  return `<div class="tablebox" data-block="t-${id}"><table>${rows.map((r,i)=>{
    const tag=i?'td':'th';
    return `<tr>${r.map(v=>`<${tag}>${rich(v)}</${tag}>`).join('')}</tr>`;
  }).join('')}</table></div>`;
}
function unitButton(command,title,shape){
  return `<button data-act="${command}" title="${title}" aria-label="${title}">${icon(shape)}</button>`;
}
function lessonStatus(row){
  const {s,done,total,answered,open}=row;
  const practice=open?act('practiceSection:'+s.id,'本节练习　'+answered+' / '+total,'link'):
    total?'<small>已作答 '+answered+' / '+total+'</small>':'';
  return practice+(done?'<span class="sectionDone">✓ 已学完</span>':act('markSection:'+s.id,'确认学完本节','sectionMark'));
}
function completeChapter(){
  if(!Core.finishIfReady(book,u,day()))return false;
  chapterEffects();
  return true;
}
function chapterEffects(){
  if(st.sound)host('finish');
  if(st.autoDeck)StudyTools.make(book);
  globalThis.Keepsakes?.earn(st,day(),Planner.completed);
}
async function markSection(id){
  if(st.route!=='book'||panel.open)return;
  const row=Core.sections(book,u).find(r=>r.s.id===id);
  if(!row||row.done)return;
  const bar=document.getElementById('s-'+id)?.querySelector('.sectionStatus');
  const button=bar?.querySelector('.sectionMark');
  if(!button||button.disabled)return;
  button.disabled=true;
  const owner=st,rec=u,prior=rec.confirmedSections;
  const date=day(),revision=rec.revision;
  const marks=rec.confirmedSections={...prior,[id]:date};
  // Save the section and its chapter together, even when the reader is closed immediately.
  const finished=Core.finishIfReady(book,rec,date);
  try{await save(true)}catch{
    if(rec.confirmedSections===marks){
      rec.confirmedSections=prior;
      if(finished){delete rec.completed;if(revision)rec.revision=revision;}
    }
    button.disabled=false;
    if(st===owner)toast('这节还没保存，请再试一次');
    return;
  }
  if(owner!==st||rec!==u)return;
  if(finished){
    chapterEffects();save();
    const end=page.querySelector('.paperEnd [data-act=end]');
    if(end)end.innerHTML='查看小结'+icon('next');
  }
  if(!bar.isConnected)return;
  bar.innerHTML=lessonStatus({...row,done:true});
  if(finished)toast('这一章已学完');
}
function read(){
  const rows=Core.sections(book,u);
  const updates=book.sections.filter(s=>u.revision?.sections?.includes(s.id));
  const revisit=!u.completed&&u.revision;
  page.innerHTML=`<article><header data-block="cover"><div class="unitLine"><small>${[book.subject,book.volume,book.minutes?'约 '+book.minutes+' 分钟':'',book.questions.length?book.questions.length+' 道练习':'仅阅读'].filter(Boolean).map(safe).join('　·　')}</small>
    <div class="unitNav" role="group" aria-label="单元工具">${unitButton('readingPrefs','阅读辅助','type')}</div></div>
    <h1>${safe(book.title)}</h1>${revisit?`<div class="revision">旧版已读完，更新了${[updates.length&&updates.length+' 节',Number(revisit.questions)&&revisit.questions+' 道题'].filter(Boolean).join('、')||'单元内容'} ${updates.length?act('section:'+updates[0].id,'跳到更新处','link'):act('quiz','去练习','link')}</div>`:''}</header>${book.sections.map((s,i)=>`<section class="sc ${i?'':'first'}" id="s-${s.id}">
    <div class="heading" data-block="h-${s.id}"><span>${String(i+1).padStart(2,'0')}</span><h2>${safe(s.title)}</h2>
    <button type="button" class="lessonMedia" data-act="lessonMedia:${s.id}" title="制作互动动画" aria-label="制作互动动画"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.65"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 8l6 4-6 4z"/></svg></button>
    <button type="button" class="demoPick" data-act="demo:${s.id}" title="打开模型或动画" aria-label="打开模型或动画"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.6"><path d="M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5M12 12v10"/></svg></button>
    <button title="收藏本节" aria-label="收藏本节" aria-pressed="${u.stars.includes(s.id)}" data-act="star:${s.id}" class="star ${u.stars.includes(s.id)?'active':''}">${icon('star')}</button></div>
    <div class="lessonTools">${act("graph:"+s.id,"知识图谱","link")}${act("unsure:"+s.id,"这一步没懂","link")}</div>
    ${Original.markup(s)}${paragraphs(s.body,'b-'+s.id)}${table(s.table,s.id)}${s.model?model(s.id,s.model):''}${paragraphs(s.after,'a-'+s.id)}${typeof Labs==='undefined'?'':Labs.markup(book,s)}${s.demo?act('demo:'+s.id,'查看演示 · '+safe(s.demo.caption),'link'):''}
    <div class="sectionStatus" role="group" aria-label="${safe(s.title)}的学习进度">${lessonStatus(rows[i])}</div>
    </section>`).join('')}
    ${typeof Practice==='undefined'?'':Practice.markup(book,u)}
    <footer class="paperEnd">${unitButton('sources','本单元资料','info')}${book.questions.length?act('quiz',(u.returning?'继续练习':'单元练习')+icon('next'),'turnPage'):act('end',(u.completed?'查看小结':'检查进度')+icon('next'),'turnPage')}</footer></article>`;
  $$('[data-model]').forEach(el=>fillModel(el));if(typeof Labs!=='undefined')Labs.mount();
  floating.innerHTML=`<button id="luma" title="拖动 Lumo · 按 D 再按 Z 提问" aria-label="Lumo 学习工具" aria-expanded="false">${mascot()}</button><div id="dock"></div>`;
  bearDrag();Tutor.markers();
  if(globalThis.ReadingLab){
    mountReaderLabs();
    for(const el of page.querySelectorAll('.sc button.link[data-act^="demo:"]'))el.onclick=e=>{e.stopPropagation();ReadingLab.open(el.dataset.act.slice(5))};
  }
  if(u.returning && book.questions.length)floating.insertAdjacentHTML('beforeend','<button data-act="quiz" class="back glass" aria-label="返回练习" title="返回练习">'+icon('next')+'</button>');
  if(!st.tip){st.tip=true;toast('上下滚动阅读　·　点击左下角的小人用笔');$('#toast').dataset.readingTip='';}
}
function mountReaderLabs(){
  const ref={subject:book.subject,unit:book.title,volume:book.volume||'',edition:book.editionLevel||'基础'};
  const sections=book.sections.map(s=>{
    const section=document.getElementById('s-'+s.id);
    const rows=Array.from(section.querySelectorAll('.prose[data-block],.sub[data-block]'),el=>({el,block:el.dataset.block,raw:Marks.describe(el).raw}));
    return {...ref,id:s.id,title:s.title,rows,native:s.model,demo:s.demo,trigger:section.querySelector('.demoPick')};
  });
  let preferences;
  try{preferences=JSON.parse(localStorage.getItem('lumo.panel.size'))}catch{}
  ReadingLab.mount(page,sections,{
    doubt:async(c,snap)=>{
      const data=PracticeRoom.appendDoubt(st.practiceRoom,JSON.stringify([book.id,c.id]),book.subject+' · '+book.title+' / '+c.title,snap);
      if(!await StudyTools.change(st,'practiceRoom',data))throw Error('没有保存疑问');
    },
    preferences,remember:value=>{try{localStorage.setItem('lumo.panel.size',JSON.stringify(value))}catch{}},
    list:()=>host('labIndex',ref),
    sketch:{generate:(passage,focus)=>Tutor.ask('sketch',{passage,focus}),load:()=>host('sceneRead',ref),save:raw=>host('sceneSave',{...ref,raw})},
    bind:()=>host('bindModels'),choose:()=>host('chooseDemo',{embed:false}),
    save:edits=>host('labSave',{...ref,edits}),
    load:(c,m,n)=>host('modelOpen',{...ref,section:c.id,index:m.index,title:m.title,identity:m.id,lab:n}),
    position:(r,n)=>host('labPosition',{n,x:r.x,y:r.y,w:r.width,h:r.height}).catch(()=>{}),
    stop:n=>host('labStop',{n}).catch(()=>{}),
    reflow:()=>{Drawing.paint();ReaderFocus.hide()}
  });
}
function bearDrag(){
  const el=$('#luma'), eyes=$('#gaze');
  function place(x,y,manual=false){
    const maxX=innerWidth-el.offsetWidth-6,maxY=innerHeight-el.offsetHeight-6;
    const l=Math.max(page.getBoundingClientRect().left+6,Math.min(maxX,x)),t=Math.max(6,Math.min(maxY,y));
    Object.assign(el.style,{left:l+'px',top:t+'px'});
    if(manual)st.face=[l/maxX,t/maxY];
    Tutor.placeVoice?.();
    eyes.setAttribute('transform',`translate(${(0.5-l/maxX)*58} ${(0.5-t/maxY)*58})`);
  }
  el.reset=()=>{if(st.face)place(st.face[0]*(innerWidth-el.offsetWidth-6),st.face[1]*(innerHeight-el.offsetHeight-6));else eyes.setAttribute('transform','translate(-24 23)');};
  el.reset();
  let moved=false;
  el.onpointerdown=e=>{
    moved=false;el.setPointerCapture(e.pointerId);
    const r=el.getBoundingClientRect();
    el.onpointermove=m=>{
      const x=m.clientX-e.clientX,y=m.clientY-e.clientY;
      if(moved||Math.hypot(x,y)>5){moved=true;globalThis.LumaMotion?.drag(el,x);Quick.hide();place(r.left+x,r.top+y,true);}
    };
  };
  el.onlostpointercapture=()=>{el.onpointermove=null;if(moved){globalThis.LumaMotion?.drag(el,0);save();}};
  el.onclick=e=>{if(!moved||!e.detail){globalThis.LumaMotion?.respond();Tutor.tap(e.detail===0);}moved=false;};
}
const letter=i=>'ABCDEFGHI'[i];
function flagControl(a){
  const label=a.flagged?'核对后恢复此题':'标记题目有误，暂停计分';
  return `<button class="flagQuestion" data-ans="flag" aria-pressed="${!!a.flagged}" aria-label="${label}" title="${label}">${icon('flag')}${a.flagged?'恢复':''}</button>`;
}
function question(q,i){
  const a=u.answers[q.id]||{};
  if(Written.is(q))return Written.question(q,i,a);
  const wrong=!!a.first&&!a.done;
  // A saved selection is just a draft. It has no first-attempt record until submitted.
  const selected=Number.isInteger(a.pick)&&a.pick>=0&&a.pick<q.options.length;
  const result=!a.done?'':!a.first?'已提交 · 首次记录不完整':a.skipped?(a.first.pick!=null?'已跳过重试':'标记为不会'):
    a.pick!==q.key?'回答有误':a.first.pick!==q.key?(a.retryPeeked?'看过答案后重试正确':'重试正确'):
    a.peeked?'看过答案后选对':a.first.guess?'蒙对了':'回答正确';
  const explanation=a.flagged?'':Answers.markup(q.id,`<div data-block="answer-${q.id}">
      <span class="choiceKey" hidden>参考答案 ${letter(q.key)}</span>
      ${a.done?`<small class="choiceResult">${result}${a.skipped||!selected||a.pick===q.key?'':'，你选了 '+letter(a.pick)}</small>`:''}
      ${Answers.choiceBody(q,a)}</div>
      ${act('return:'+q.section,'回到原文','link')}`);
  const hint=wrong&&!a.flagged?Answers.hint(q,Recall.lookup(book,q).hint):'';
  const final=a.flagged?'<p class="note" role="status">已暂时跳过，保留原作答。核对材料后可恢复。</p>':a.done?`<div class="submitted"><small role="status">${a.skipped?(a.first?.pick!=null?'已跳过重试':'已标记不会'):'已提交'}</small></div>`:
    `${a.makeup?'<small class="makeup">待补答 · 原单元记录保留</small>':''}
    ${wrong?`<div class="note" data-retry-notice role="status" tabindex="-1">${hint?rich(hint)+'　':''}可以再选一次。</div>`:''}
    <div class="act">${wrong?'<small>已保留首次作答</small>':`<label><input type="checkbox" ${a.guess?'checked':''} data-ans="guess">　蒙的</label>`}
    <button data-ans="skip">${wrong?'跳过重试':'不会'}</button>
    <button data-ans="submit" class="primary" ${selected?'':'disabled'}>${wrong?'再次提交':'提交本题'}</button></div>`;
  return `<section class="question" data-q="${i}" id="q-${q.id}"><div data-block="q-${q.id}">
    <div class="qsource">${i+1}.</div>
    <div class="qtext">${rich(q.stem)}</div>
    <div class="choices ${q.options.some(o=>o.length>17)?'longOptions':''}" role="radiogroup" aria-label="第 ${i+1} 题">${q.options.map((opt,j)=>`<button class="opt" role="radio" aria-checked="${a.pick===j}" tabindex="${j===(selected?a.pick:0)?0:-1}" aria-keyshortcuts="${j+1}" data-ans="choose" data-value="${j}" ${a.done||a.flagged?'disabled':''}><strong>${letter(j)}</strong><span>${rich(opt)}</span></button>`).join('')}</div></div>
    ${final}<small class="seen" ${Answers.seen(a)?'':'hidden'}>${Answers.seen(a)}</small>
    ${a.done&&!a.flagged&&(Core.difficult(q,a)||a.skipped)?Recall.recap(book,q):''}${explanation}${flagControl(a)}</section>`;
}
function total(){return book.questions.filter(q=>u.answers[q.id]?.done&&!u.answers[q.id].flagged).length;}
function waitingCheck(){return book.questions.filter(q=>u.answers[q.id]?.flagged).length;}
function unanswered(q){const a=u.answers[q.id];return !a?.done&&!a?.flagged;}
function countLine(){
  const n=waitingCheck();return '已处理 '+total()+' / '+(book.questions.length-n)+(n?'　待核 '+n:'');
}
function materialFor(q){
      const m=q.material;
      return m?`<figure class="shared" data-block="material-${q.id}"><figcaption>${safe(m.caption)}</figcaption>
        <img src="data:image/png;base64,${m.png}" alt="${safe(m.alt)}" draggable="false">
        <details><summary>查看原题引文</summary>${safe(m.text)}${m.note?`<p>${safe(m.note)}</p>`:''}</details></figure>`:'';
}
function quiz(){
  page.innerHTML=`<article><header class="workTitle"><h1>${safe(book.title)}</h1><small>题源待核，不计成绩或掌握度</small></header>
    ${book.questions.map((q,i)=>materialFor(q)+question(q,i)).join('')}<footer class="paperEnd">${act('complete','完成单元'+icon('next'),'turnPage')}</footer></article>`;
  floating.innerHTML=`<nav id="quizBar" aria-label="练习导航">
    <button data-act="leaveQuiz" aria-label="退出练习" aria-keyshortcuts="Escape" title="退出练习，保留进度并返回正文">
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      正文
    </button>
    <span id="count" role="status">${countLine()}</span>${unitButton('sources','查看全部题源','info')}
  </nav><div id="dock"></div>`;
  focusQ=Math.max(0,book.questions.findIndex(q=>q.id===u.positions.quiz?.focus));
}
function respond(index,action,value){
  if(st.route!=='quiz'||panel.open||!Number.isInteger(index))return;
  const q=book.questions[index];
  if(!q)return;
  const written=Written.is(q);
  if(!['submit','skip','flag'].includes(action)&&(written||!['choose','guess'].includes(action)))return;
  const a=u.answers[q.id]||{};
  if((a.done||a.flagged)&&action!=='flag')return;
  const node=$('#q-'+q.id);
  if(!node)return;
  const prior=a.first,focused=node.contains?.(document.activeElement);
  if(written&&action!=='flag'){
    if(!Written.submit(q,a,action==='skip'))return;
  }else if(!Core.answer(a,action,q,value))return;
  u.answers[q.id]=a;
  focusQ=index;
  if(action==='flag'&&!a.flagged&&!a.done&&u.completed)a.makeup=true;
  if(!prior&&a.first){
    const date=a.firstDay=day();
    const record=st.days[date]??={};
    record.id=book.id;record.lastStudy=Date.now();record.lastSection=q.section;
    record.submits=Number.isSafeInteger(record.submits)?record.submits+1:1;
  }
  if(action==='choose'){
    node.querySelectorAll('.opt').forEach((el,i)=>{
      el.setAttribute('aria-checked',a.pick===i);el.tabIndex=a.pick===i?0:-1;
    });
    node.querySelector('[data-ans=submit]').disabled=a.pick==null;
  }else if(action==='guess'){
    node.querySelector('[data-ans=guess]').checked=!!a.guess;
  }else{
    const y=page.scrollTop;
    const old=node.querySelector('.explain');
    const wasOpen=old&&!old.querySelector('.explanation').hidden;
    const size=parseInt(old?.style.getPropertyValue('--answer-size'))||100;
    node.outerHTML=question(q,index);
    const next=$('#q-'+q.id+' .explain');
    if(next&&wasOpen)Answers.setOpen(next,true);
    if(next)Answers.scale(next,size);
    $('#count').textContent=countLine();
    if(action==='flag'){
      const flag=$('#q-'+q.id+' [data-ans=flag]');
      flag.focus({preventScroll:true});
      toast(a.flagged?'已移到「复习与错题」的待核区':a.makeup?'已恢复，请补答这一题':'已恢复，保留原作答');
    }else if(focused){
      // Replacing the section drops keyboard focus. Keep it on this question
      // without revealing the answer, selecting an option or jumping ahead.
      const current=$('#q-'+q.id);
      const target=current.querySelector('[data-retry-notice]')||current;
      target.tabIndex=-1;target.focus({preventScroll:true});
    }
    page.scrollTop=y;
    Drawing.paint();progress();
  }
  if(action==='submit'&&a.done&&!u.completed){
    if(completeChapter())toast('本章所有小节已学完');
    else if(Core.sections(book,u).find(r=>r.s.id===q.section)?.done)toast('本节练习已做完');
  }
  snapshot();save(true);
  if(action==='submit'&&!written&&a.done&&a.pick===q.key&&!a.first?.guess&&!a.peeked&&!a.retryPeeked){
    globalThis.LumaMotion?.celebrate?.($('#q-'+q.id+' .submitted'),true);
  }
}
function writtenEvent(e){
  if(st.route!=='quiz'||panel.open)return;
  const target=e.target,node=target.closest('.question.written');
  if(!node||node.isConnected===false)return;
  const index=Number(node.dataset.q),q=book.questions[index];
  if(!Written.is(q)||node.id!=='q-'+q.id||target.closest('.explanation')?.hidden)return;
  focusQ=index;
  const a=u.answers[q.id]||{};
  if(target.matches('textarea,.onPaper')){
    if(a.done||a.flagged||a.first)return;
    u.answers[q.id]=a;
    Written.edit(node,target,a);snapshot();save(!target.matches('textarea'));return;
  }
  if(target.matches('[data-ai-submit]')){
    respond(index,'submit');
    const compare=$('#q-'+q.id+' [data-compare]');
    if(compare)compare.click();
    return;
  }
  if(target.matches('[data-compare]'))return void Written.compare(target,q,a,()=>{
    node.querySelector('.writtenRecall').innerHTML=Core.difficult(q,a)?Recall.recap(book,q):'';
    Drawing.paint();progress();snapshot();save(true);
  });
  if(!Written.changeAssessment(node,target,q,a))return;
  if(target.matches('[data-rating]')){
    node.querySelector('.writtenRecall').innerHTML=Core.difficult(q,a)?Recall.recap(book,q):'';
    Drawing.paint();progress();
  }
  snapshot();save(true);
}
page.addEventListener('input',e=>{if(e.target.matches('textarea'))writtenEvent(e);});
page.addEventListener('change',e=>{if(e.target.matches('.onPaper,[data-point]'))writtenEvent(e);});
page.addEventListener('click',e=>{if(e.target.matches('[data-rating],[data-compare],[data-ai-submit]'))writtenEvent(e);});
function go(route,target){
  if(route==='end'&&!u.completed){
    const missing=Core.sections(book,u).find(r=>!r.done&&Planner.allowed(st,book,r.s,day()))?.s;
    if(!missing&&Core.nextSection(book,u)){
      show('<h2>本单元还有暂停的小节</h2><p>已学进度已保留，恢复排课后可以接着学。</p><div class="foot">'+act('studyPauses','暂停与恢复')+act('today','今日安排','primary')+'</div>');
      return;
    }
    if(missing){
      show('<h2>还有小节没学完</h2><p>「'+safe(missing.title)+'」还没完成。做完本节全部练习，或在正文末尾确认学完。</p><div class="foot">'+act('close','稍后再学')+act('section:'+missing.id,'回到本节','primary')+'</div>');
      return;
    }
    completeChapter();
  }
  const previousFace=globalThis.LumaMotion?.depart();
  Today.record();Tutor.leave();
  if(route==='quiz'&&!book.questions.length)route='book';
  if(panel.open)panel.close();
  clearTimeout(scrollTimer);
  host('stop');
  if(reader()) {Drawing.end();snapshot();$$('[data-model]').forEach(m=>m.stop());}
  if(st.route==='quiz' && route==='book')u.returning=true;
  globalThis.CheckIn?.close();
  const entrance=route==='end'||(route==='book'&&st.route==='start'&&!u.returning);
  if(entrance)nextLook();
  st.route=route;
  if(route==='quiz')u.returning=false;
  if(route==='end'){
    Today.boundary();
    st.resume='end';
    st.day=day();
  }
  if(reader()){
    const record=st.days[day()]??={submits:0};
    record.id=book.id;
    st.day=day();
    st.resume=route;u.route=route;
  }
  render(target);
  if(globalThis.LumaMotion)LumaMotion.arrive(previousFace,route,entrance);
  else if(entrance)launchGreeting();
  save(true);
}
function render(target){
  globalThis.ReadingLab?.clear();
  globalThis.Companion?.clear();
  if(typeof Sidebar!=='undefined')Sidebar.sync();
  ReaderFocus.render();
  Marks.clear();
  page.classList.toggle('quiz-page',st.route==='quiz');
  globalThis.PenGlass?.detach();
  floating.innerHTML='';page.scrollTop=0;page.scrollLeft=0;chrome();
  if(!reader()){
    const tip=$('#toast');
    if(tip?.dataset?.readingTip!=null){tip.className='';tip.textContent='';delete tip.dataset.readingTip;}
    Drawing.mount([],save);start();progress();return;
  }
  if(st.route==='book'){read();globalThis.Companion?.read();}else quiz();
  $('article').style.zoom=st.zoom+'%';
  Drawing.mount(u.ink[st.route],save);
  page.focus({preventScroll:true});
  restore();
  if(target)jumpTo(target);
  if(st.route==='book')Marks.mount();
}
function jumpTo(target){
  const node=document.getElementById(target);
  if(!node)return;
  if(node.closest('.sc')!==page.querySelector('.labSource')?.closest('.sc'))globalThis.ReadingLab?.close(false);
  if(node.dataset.q!==undefined)focusQ=Number(node.dataset.q);
  node.scrollIntoView({block:'start'});
  // Persist explicit jumps now, even if the app closes before the delayed scroll handler.
  snapshot();progress();
}
globalThis.studyResume=name=>Object.hasOwn(st.resumeBySubject||{},name)?st.resumeBySubject[name]:st.current;
function resumeLesson(b){
  return switchTo(...Core.resumePath(b,st.units[b.id],s=>Planner.allowed(st,b,s,day())));
}
function switchTo(key,route,target){
  Today.record();Tutor.leave();
  const next=books.find(b=>b.id===key);if(!next)return;
  if(reader()&&next===book){
    if(!route||route===st.route){
      if(panel.open)panel.close();
      page.focus({preventScroll:true});
      if(target){Drawing.end();host('stop');jumpTo(target);save(true);}
    }else go(route,target);
    return;
  }
  if(reader()){Drawing.end();snapshot();$$('[data-model]').forEach(m=>m.stop());}
  const fallback=st.current===key?st.resume:undefined;
  if(!target)(st.resumeBySubject??={})[next.subject]=key;
  st.current=key;book=next;u=Core.unit(st,key);
  st.route='start';
  go(route||Courses.resume(next,u,fallback),target);
}
function examDueLinks(limit=1){
  if(!Array.isArray(st.exams?.attempts))return '';
  const cfg=Planner.settings(st),clock=new Date(),subjects=Subjects.names();
  return Exam.upcomingDrills(st.exams,day(),cfg.finished).filter(x=>subjects.includes(x.subject)&&!Planner.held(st,'subject:'+x.subject,day())&&Subjects.active(cfg,x.subject,day(),{nowMinutes:clock.getHours()*60+clock.getMinutes()})).slice(0,limit).map(x=>
    row('examDue:'+x.index,x.subject+' · 到期重练 '+x.n+' 题',x.title+' · 单独记录','review')).join('');
}
function review(stars){
  if(!stars)return Mistakes.open(books,st,day(),Recall.lookup);
  Panels.favorites();
}
async function action(key){
  const [op,id,anchor]=key.split(':');
  if(globalThis.StudyDesk?.open(op,id))return;
  if(op==='lumaHome')return MeetLuma.home();
  if(op==='welcomeTour')return MeetLuma.replay();
  if(Today.dispatch(op,id,anchor))return;
  if(['aiSettings','askTutor','disableAI','forgetAI','confirmForget'].includes(op))return Tutor.handle(op);
  switch(op){
    case 'modelHub':case 'recognition':
      await host('siliconPanel');await Tutor.init();await CloudVoice.refresh();await action('settings:voice');break;
    case 'lessonMedia':{
      const section=book.sections.find(s=>s.id===id);
      if(section)ReadingLab.compose(id);
      break;
    }
    case 'markGo':case 'markDelete':Marks.action(op,id,anchor);break;
    case 'webPractice':if(typeof Practice!=='undefined')await Practice.handle(id);break;
    case 'studentSync':await host('studentSync');break;
    case 'backups':await Backup.open();break;
    case 'exam':await exams();break;
    case 'eraseReview':await exams({review:Number(id),erase:true});break;
    case 'examDue':case 'examReview':await exams({review:Number(id),due:op==='examDue'});break;
    case 'reserve':{
      const pick=Today.paperSlot();
      if(!pick||pick.id!==id){Today.sheet();toast('当前时间或进度已变化，已刷新今日安排。');break;}
      await exams(id);break;
    }
    case 'close':Panels.dismiss();break;

    case 'leaveQuiz':
      if(st.route==='quiz')go('book');
      break;
    case 'book':
      if(st.route==='start')resumeLesson(books.find(b=>b.subject===book.subject&&!st.units[b.id]?.completed)||book);
      else go('book');
      break;
    case 'quiz':case 'end':go(op);break;
    case 'complete':{
      const missing=book.questions.find(unanswered);
      if(u.completed||!missing)go('end');
      else show(`<h2>还有 ${book.questions.filter(unanswered).length} 道没完成</h2><p>现在退出会保留进度，未提交的题不计对错。</p><div class="foot">${act('leaveQuiz','暂时退出')}${act('locate:'+missing.id,'去第一道未完成的题','primary')}</div>`);
      break;
    }
    case 'locate':panel.close();jumpTo('q-'+id);save(true);break;
    case 'section':go('book','s-'+id);break;
    case 'return':u.returning=true;go('book','s-'+id);break;
    case 'star':{
      u.stars=u.stars.includes(id)?u.stars.filter(x=>x!==id):[...u.stars,id];
      const btn=$('#s-'+id+' .star');btn.classList.toggle('active');btn.setAttribute('aria-pressed',u.stars.includes(id));
      if(u.stars.includes(id))Companion.star();
      save(true);toast(u.stars.includes(id)?'已收藏这一节':'已取消收藏');break;
    }
    case 'starGo':switchTo(id,'book','s-'+anchor);break;
    case 'wrong':switchTo(id,'quiz','q-'+anchor);break;
    case 'markSection':return markSection(id);
    case 'practiceSection':{
      const q=Core.sections(book,u).find(r=>r.s.id===id)?.open;
      if(q)go('quiz','q-'+q.id);
      break;
    }
    case 'continueUnit':{
      const b=books.find(x=>x.id===id);
      if(b)resumeLesson(b);
      break;
    }
    case 'switch':switchTo(id);break;
    case 'memoList':Memo.list(Memo.entries(books,st,Tutor.notesFor));break;
    case 'stars':case 'review':review(op==='stars');break;
    case 'deleteCourse':await Studio.remove(id);break;
    case 'books':Courses.open();break;
    case 'coursesBack':Courses.open(true);break;
    case 'demo':if(globalThis.ReadingLab)ReadingLab.open(id);else await Demonstration.open(book.sections.find(s=>s.id===id));break;
    case 'archives':Archives.list(id);break;
    case 'archiveView':await Archives.open(id,anchor);break;
    case 'outline':Courses.outline(id||st.current);break;
    case 'practice':switchTo(id,'quiz');break;
    case 'originals':await SourceLibrary.show(books.find(b=>b.id===id)?.subject);break;
    case 'library':await SourceLibrary.show();break;
    case 'sourceUnitsBack':await SourceLibrary.show('',Number(id));break;
    case 'folder':host('library');panel.close();break;
    case 'vaults':Vaults.display();break;
    case 'portrait':LumoPortrait.open();break;
    case 'wardrobe':Keepsakes.wardrobe();break;
    case 'buddies':Keepsakes.buddies();break;
    case 'looks':looks();break;
    case 'evidence':Evidence.open();break;
    case 'readingPrefs':ReaderFocus.open();break;
    case 'settings':Panels.settings(id);break;
    case 'sources':Panels.sources();break;
    case 'pageView':Original.open(id);break;
    case 'pdf':await Studio.choose('pdf');break;
    case 'draftOpen':Drafts.open();break;
    case 'draftStop':Drafts.stop();draftTask();break;
    case 'import':ImportGuide.open();break;
    case 'agentHelp':ImportGuide.external();break;
    case 'providerPortal':
      try{if(!await host('providerPortal',{provider:id}))toast('无法打开官网，请检查默认浏览器。');}
      catch{toast('暂时无法打开官网。');}
      break;
    case 'speechSet':
    case 'voiceSet':
      Tutor.leave();
      const configured=await host(op,{site:id});if(configured?.enabled)await host('voiceMode',{mode:op==='speechSet'?id:'cloud'});await Tutor.init();await CloudVoice.refresh();await action('settings:voice');break;
    case 'voiceSample':await CloudVoice.sample(id);break;
    case 'sampleStop':CloudVoice.stopSample();break;
    case 'studySkills':ImportGuide.study();break;
    case 'memory':Studio.memory();break;
    case 'pasteNotes':Studio.paste();break;
    case 'pickFile':await Studio.choose();break;
    case 'studio':Studio.manage($('#courseSubject')?.value||undefined);break;
    case 'speak':panel.close();await Aloud.toggle();break;
    case 'stop':await Aloud.stop();panel.close();break;
  }
}
function failure(e){show('<h2>未完成操作</h2><p>'+safe(e.message||e)+'</p><div class="foot">'+act('close','知道了','primary')+'</div>');}
panel.addEventListener('close',()=>CloudVoice.stopSample());
panel.addEventListener('cancel',e=>{
  if(!e.defaultPrevented&&Panels.parentTab()&&!panel.classList.contains('settingsView')){
    e.preventDefault();Panels.dismiss();
  }
});
panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)Panels.dismiss();}});
document.addEventListener('click',e=>{
  const disclosure=e.target.closest('.reveal,[data-delta]');
  if(disclosure){Answers.handle(disclosure);return;}
  const target=e.target.closest('[data-act],[data-ans]');
  if(!target)return;
  if(target.dataset.act){
    Panels.remember(target);
    if(target.closest('#sidebar')){
      if(globalThis.Workspace?.current()==='exam')Workspace.dismiss();
      if(!['books','review','exam'].includes(target.dataset.act)){Tutor.blur();Memo.close();}
    }
    action(target.dataset.act).catch(failure);
  }
  else if(target.dataset.ans==='choose' && !getSelection().isCollapsed)return;
  else respond(Number(target.closest('.question').dataset.q),target.dataset.ans,Number(target.dataset.value));
});
let fade;
document.addEventListener('pointerdown',e=>{
  clearTimeout(fade);
  if(e.target.closest('article') && !getSelection().isCollapsed)getSelection().removeAllRanges();
});
document.addEventListener('pointerup',()=>{
  if(!reader()||!Drawing.reading())return;
  fade=setTimeout(()=>{if(!getSelection().isCollapsed)getSelection().removeAllRanges();},970);
});
const editingText=el=>el?.isContentEditable||!!el?.closest?.('textarea,select,input:not([type=checkbox]):not([type=radio]),[role=textbox]');
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target.closest?.("#sidebar")||Exam.visible()||e.isComposing||e.keyCode===229||e.metaKey||e.ctrlKey||e.altKey)return;
  if(panel.open){
    if(e.key==='Escape'&&panel.querySelector('#courseList')){
      e.preventDefault();
      if(e.repeat)return;
      const query=panel.querySelector('#courseQuery');
      if(query?.value){
        query.value='';
        query.dispatchEvent(new Event('input',{bubbles:true}));
        query.focus();
      }else Panels.dismiss();
    }else if(e.key==='Escape'&&(panel.dataset.place||Panels.parentTab())){e.preventDefault();if(!e.repeat)Panels.dismiss();}
    return;
  }
  const options=$('#dayOptions:popover-open');
  if(options){
    if(e.key==='Escape'){
      e.preventDefault();options.hidePopover();$('.dayMore')?.focus({preventScroll:true});
    }
    return;
  }
  if(editingText(e.target)){
    if(e.key==='Escape'&&e.target.closest?.('.question.written')){e.preventDefault();e.target.blur();action('leaveQuiz').catch(failure);}
    return;
  }
  if(e.key==='Escape'){
    e.preventDefault();
    if(e.repeat)return;
    if(!getSelection().isCollapsed){getSelection().removeAllRanges();return;}
    if($('#sidebar')){Sidebar.toggle();return;}
    if($('#pens')){Drawing.end();Drawing.close();return;}
    if(st.route==='quiz')action('leaveQuiz').catch(failure);
    else void Aloud.stop();
    return;
  }
  if(e.code==='Space'&&!e.repeat&&!reader()&&book&&!e.target.closest?.('input,textarea,summary,button,[contenteditable]')){
    e.preventDefault();$('.intro .primary[data-act="begin"]')?.click();return;
  }
  if(st.route!=='quiz'||e.target.closest?.('summary,input:not([data-ans=guess]),button:not(.opt)'))return;
  const option=e.target.closest?.('.opt');
  if(!Drawing.reading()){
    if(option&&(e.key==='Enter'||e.code==='Space'))e.preventDefault();
    return;
  }
  const arrow=option&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key);
  const digit=/^[1-9]$/.test(e.key);
  if(!arrow&&e.key!=='Enter'&&!digit)return;
  if(e.repeat){e.preventDefault();return;}
  const selected=e.target.closest?.('.question');
  if(!selected&&e.target.closest?.('button,input'))return;
  const viewport=page.getBoundingClientRect();
  const lower=viewport.bottom||innerHeight,upper=viewport.top||0;
  const visible=$$('.question').filter(n=>{
    const r=n.getBoundingClientRect();
    return r.top<lower-50&&r.bottom>upper+50;
  });
  const unfinished=visible.filter(n=>unanswered(book.questions[Number(n.dataset.q)]));
  // Scrolling doesn't blur an option. Never redirect a keystroke intended
  // for an offscreen option to a different, unanswered question.
  if(selected){
    if(!unfinished.includes(selected)){e.preventDefault();return;}
    const box=option?.getBoundingClientRect?.();
    if(box&&(box.bottom<=upper||box.top>=lower)){e.preventDefault();return;}
    focusQ=Number(selected.dataset.q);
  }
  if(!unfinished.length)return;
  if(!unfinished.some(n=>Number(n.dataset.q)===focusQ)){
    // A stray Return must never submit another visible question's saved draft.
    if(!digit){e.preventDefault();return;}
    focusQ=Number(unfinished[0].dataset.q);
  }
  const q=book.questions[focusQ];
  if(!q||Written.is(q))return;
  e.preventDefault();
  const index=Number(option?.dataset?.value);
  if(e.key==='Enter'&&(!option||u.answers[q.id]?.pick===index)){
    respond(focusQ,'submit');return;
  }
  const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
  const choice=digit?Number(e.key)-1:arrow?(index+delta+q.options.length)%q.options.length:index;
  if(!Number.isInteger(choice)||choice<0||choice>=q.options.length)return;
  respond(focusQ,'choose',choice);
  const button=$('#q-'+q.id+' [data-value="'+choice+'"]');
  if(button){
    button.focus({preventScroll:true});
    const r=button.getBoundingClientRect();
    if(r.top<upper||r.bottom>lower)button.scrollIntoView({block:'nearest',inline:'nearest'});
  }
});
window.addEventListener('resize',()=>{if(reader()){Drawing.paint();$('#luma')?.reset();Tutor.placeVoice();progress();}});
window.receive=(key,value)=>{
  if(key==='voiceError'){toast(String(value));return;}
  if(key==='aloud'){if(value?.id?.startsWith('sample-'))CloudVoice.receive(value);else if(value?.id?.startsWith("guide-"))Guide.receive(value);else Aloud.receive(value);return;}
  if(!st)return;
  if(key==='openPack'){
    if(Exam.visible()||waitingForPapers||st.route==='quiz'||panel.open&&!panel.querySelector('.incomingPack,.addCourse,#skillText')){
      host('dropPendingPacks').catch(()=>{});return toast('请先结束当前操作，再打开课程包');
    }
    Studio.choose('pack').catch(failure);return;
  }
  if(key==='penAction'){PenGlass.perform(value);return;}
  if(key==='navAction'){Navigation.perform(value);return;}
  if(key==='quickAction'){Quick.perform(value);return;}
  if((key==='undo'||key==='redo')&&editingText(document.activeElement)){
    // The native menu handles these shortcuts. Keep editing inside the field.
    document.execCommand?.(key);return;
  }
  if(globalThis.Workspace?.current()&&['navigation','courses','import','today','vaults'].includes(key)){
    if(key==='navigation'){nav(value==='keyboard');return;}
    if(key==='courses'&&Workspace.current()==='books'){Workspace.dismiss();return;}
    if(globalThis.Workspace?.current()==='exam')Workspace.dismiss();
    action(({courses:'books',import:'import',today:'lumaHome',vaults:'vaults'})[key]).catch(failure);return;
  }
  if(Exam.visible()||waitingForPapers){if(key==='blur')save(true);return;}
  if(key==='materialDrop'){
    if(panel.open&&!panel.querySelector('.addCourse')||globalThis.MeetLuma?.active()||st.route==='quiz')return toast('先完成当前操作，再拖入资料');
    Studio.choose('drop',value).catch(failure);return;
  }
  if(key==='today'&&!panel.open){MeetLuma.home();return;}
  if(key==='pause'){if(Guide.active()&&Guide.playing())Guide.toggle();Today.pause(); $$('[data-model]').forEach(m=>m.stop());host('stop');return; }
  if(key==='dictation'){Tutor.heard(value);return;}
  if(key==='blur'){if(panel.open&&panel.classList.contains('nav')){Navigation.hide();panel.close();}Tutor.blur();Today.blur();Drawing.end();snapshot();save(true);return;}
  if(key==='active'){Today.active();globalThis.PenGlass?.refresh();return;}
  if(globalThis.MeetLuma?.active())return;
  if(key==='vaults'&&!panel.open){Tutor.close();Vaults.display();return;}
  if(key==='navigation'){nav(value==='keyboard');return;}
  if(key==='courses'&&$('#courseList')&&panel.open){panel.close();return;}
  if(panel.open)return;
  if(key==='readingPrefs'){ReaderFocus.open();return;}
  if(key==='courses'){Courses.open();return;}
  if(key==='outline'){Courses.outline(st.current);return;}
  if(key==='pdf'||key==='import'){action(key).catch(failure);return;}
  if(!reader())return;
  if((key==='tools'||key==='undo'||key==='redo')&&editingText(document.activeElement))return;
  if(key==='tools'){ReaderFocus.hide();Drawing.toggle(true);}
  if(key==='undo'||key==='redo')Drawing.change(key);
  if(key==='zoom')zoom(100);
  if(key==='plus')zoom(st.zoom+10);
  if(key==='minus')zoom(st.zoom-10);
  if(key==='pinch')zoom(value*100);
};
function dismissDayOptions(){
  document.getElementById('dayOptions')?.hidePopover();
}
window.addEventListener('resize',dismissDayOptions);
page.addEventListener('scroll',dismissDayOptions);
async function boot(){
  const data=await host('load');vaultSession=data.vaultSession;Vaults.init(data.vaults);
  const errors=data.errors||[];
  for(const file of data.items){
    try{const b=Core.parse(file);if(!books.some(x=>x.id===b.id))books.push(b);}
    catch(e){errors.push(file.name+' · '+e.message);}
  }
  st=Core.profile(data.state);Panels.palette(st.palette);Panels.typeface(st.typeface);Archives.init(data.archives);
  if(st.paperStudy&&(st.paperStudy.chain||data.bookBlocks)){
    const previous=st.paperStudy;
    try{
      let sheets=StudySchedule.paperState(previous);
      if(!sheets.chain)sheets=BookBlocks.attach(sheets,JSON.parse(data.bookBlocks));
      else if(BookBlocks.next(sheets.chain)?.since){
        sheets=structuredClone(sheets);BookBlocks.act(sheets,'pause');
      }
      const rolled=BookBlocks.rollover(sheets,BookBlocks.today(),st.fixedStudy,st.studyLimits,st.studyPauses);
      if(rolled?.error)errors.push(rolled.error);
      if(!previous.chain||rolled?.updated||BookBlocks.next(previous.chain)?.since){
        st.paperStudy=rolled?.updated||sheets;
        await save(true);
      }
    }catch(e){st.paperStudy=previous;errors.push('英语课表未变更。'+e.message)}
  }
  if(!Vaults.personal()&&!st.planSettings?.subjects)st.planSettings={subjects:{}};
  Studio.init(books);
  window.afterImport=names=>Today.prefs(names);
  u=Core.enter(st,books,day());
  book=books.find(b=>b.id===st.current);
  await CloudVoice.refresh();
  await Tutor.init().catch(()=>toast('未能读取服务设置，已切到本机学习'));
  MeetLuma.init(data);
  if(data.applicationLaunch&&!MeetLuma.active())CheckIn.prepare();
  globalThis.Companion?.watch?.();
  Today.begin();render();
  if(MeetLuma.active())MeetLuma.show();
  if(CheckIn.active())save(true);
  if(Array.isArray(st.exams?.attempts)&&st.exams.attempts.some(a=>a&&a.status==='running'))await exams().catch(failure);
  else if(!data.quietLaunch&&!MeetLuma.active()&&(!data.applicationLaunch||!globalThis.LumaMotion?.launch(CheckIn.short())))launchGreeting();
  window.prepareDraftExit=Drafts.prepareExit;
  window.flush=async()=>{await StudyDesk.stopBlocks();Today.record();Tutor.leave();Drawing.end();snapshot();await save(true);};
  if(await host('packReady').catch(()=>false))await Studio.choose('pack').catch(failure);
  if(errors.length)failure(errors.join('\n'));
}
// A fast local bridge can finish loading before the remaining deferred reader
// modules have registered. A saved open lesson needs them on its first paint.
window.ready=new Promise(resolve=>{
  if(document.readyState==='complete')resolve();
  else document.addEventListener('DOMContentLoaded',resolve,{once:true});
}).then(boot).catch(e=>{warning('无法打开本地资料 · '+(e.message||e));throw e;});
