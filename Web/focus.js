'use strict';
// Preference values are bounded steps, never arbitrary style strings from a backup.
globalThis.ReaderFocus=(()=>{
  const bounded=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max?v:0;
  function parse(v){
    return {line:bounded(v?.line,-2,4),gap:bounded(v?.gap,0,5),
      follow:v?.follow===true,shade:bounded(v?.shade,0,3)};
  }
  const leading=n=>Number((1.86+n*.12).toFixed(2));
  const tracking=n=>n?(n*2)/100+'em':'normal';
  if(typeof document==='undefined')return {parse,leading,tracking};
  const viewport=document.getElementById('scroll'),band=document.getElementById('readingBand');
  const hit=document.getElementById('whereAmI'),time=document.getElementById('readingTime');
  let prefs=parse(),frame,point,lastScroll,percent=0;
  function showTime(){
    if(!reader()||panel.open||Exam.visible()||!Drawing.reading())return hideTime();
    const quiz=st.route==='quiz',rect=viewport.getBoundingClientRect();
    const blocks=viewport.querySelectorAll(quiz?'.question':'.sc');
    const target=rect.top+Math.min(100,rect.height*.25);
    let index=0;
    while(index+1<blocks.length&&blocks[index].getBoundingClientRect().bottom<target)index++;
    const end=viewport.scrollTop>0&&viewport.scrollTop+viewport.clientHeight>=viewport.scrollHeight-3;
    if(end&&!quiz&&blocks.length)index=blocks.length-1;
    const fraction=quiz||end?1:percent/100;
    const {minutes,count}=Planner.readingEstimate(book,u,st.plan?.calibration,fraction);
    const at=blocks.length?'第 '+(index+1)+' / '+blocks.length+(quiz?' 题':' 节'):'';
    const parts=[at,count?'还有 '+count+' 题未提交':'',minutes?'本单元剩余约 '+minutes+' 分钟':'已到末尾，暂无未答题'];
    time.textContent=parts.filter(Boolean).join('　·　');
    hit.setAttribute('aria-valuetext',time.textContent);
    time.hidden=false;
  }
  function hideTime(){
    time.hidden=true;hit.removeAttribute('aria-valuetext');
  }
  function position(value){
    const enabled=reader();
    if(hit.hidden!==!enabled)hit.hidden=!enabled;
    if(!enabled)return hideTime();
    percent=value;
    const v=String(Math.round(percent));
    if(hit.getAttribute('aria-valuenow')!==v)hit.setAttribute('aria-valuenow',v);
    if(!time.hidden)showTime();
  }
  for(const event of ['pointerenter','focus'])hit.addEventListener(event,showTime);
  for(const event of ['pointerleave','blur','pointerdown'])hit.addEventListener(event,hideTime);
  hit.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.stopPropagation();e.preventDefault();hideTime();viewport.focus({preventScroll:true});}
  });
  const fixed=new Map();
  function setSpace(el,p){
    el.style.setProperty('--read-leading',String(leading(p.line)));
    el.style.setProperty('--read-stem',String(+(1.65+p.line*.12).toFixed(2)));
    el.style.setProperty('--read-tracking',tracking(p.gap));
  }
  function glass(el,shade){
    el.style.setProperty('--mist',[0,.09,.16,.24][shade]);
    el.style.setProperty('--frost',[0,.8,1.45,2.3][shade]+'px');
    el.classList.toggle('noMist',!shade);
  }
  function shine(el,x){
    el.style.setProperty('--shine',Math.round(x/8)*8+'px');
  }
  // Cut a rounded, clear aperture in a single frosted layer. The preview
  // uses the same geometry. Avoid resampling the whole page on horizontal moves.
  function place(lens,x,y,w,h,W,H,dx=0,dy=0,animate=true){
    const key=[x,y,w,h,W,H,dx,dy].join('/');
    if(!lens.hidden&&lens.dataset.box===key)return;
    const delta=Math.abs(parseFloat(lens.style.top)-y-dy);
    lens.classList.toggle('glide',animate&&!lens.hidden&&delta<Math.min(96,h*1.5));
    lens.dataset.box=key;
    Object.assign(lens.style,{top:y+dy+'px',left:x+dx+'px',width:w+'px',height:h+'px'});
    const r=Math.min(w,h)/2,L=x+r,R=x+w-r,B=y+h;
    const hole=`M0 0H${W}V${H}H0Z M${L} ${y}H${R}A${r} ${r} 0 0 1 ${R} ${B}H${L}A${r} ${r} 0 0 1 ${L} ${y}Z`;
    lens.style.setProperty('--aperture','path(evenodd,"'+hole+'")');
    for(const [name,value] of Object.entries({left:-x,top:-y,width:W,height:H})){
      lens.style.setProperty('--veil-'+name,value+'px');
    }
    lens.hidden=false;
  }
  function render(){
    hide();hideTime();fixed.clear();
    prefs=parse(st.readingPrefs);
    viewport.dataset.readLine=prefs.line;viewport.dataset.readGap=prefs.gap;
    setSpace(viewport,prefs);
    glass(band,prefs.shade);
  }
  // A freehand stroke is anchored to a block, not the word underneath. Keep the
  // block's original spacing until the last persistent stroke has been erased.
  function anchorInk(strokes){
    const ids=new Set();
    for(const s of strokes||[]){
      if(!s?.id||ids.has(s.id))continue;
      ids.add(s.id);
      const p=parse({line:s.rh,gap:s.rg});
      let found=fixed.get(s.id);
      if(found?.node.isConnected&&found.line===p.line&&found.gap===p.gap)continue;
      const node=viewport.querySelector('[data-block="'+CSS.escape(String(s.id))+'"]');
      if(!node)continue;
      fixed.set(s.id,{node,...p});setSpace(node,p);
    }
    for(const [id,{node}] of fixed){
      if(ids.has(id)&&node.isConnected)continue;
      for(const property of ['--read-leading','--read-stem','--read-tracking'])node.style.removeProperty(property);
      fixed.delete(id);
    }
  }
  function hide(){
    point=null;band.hidden=true;
    if(frame!=null)cancelAnimationFrame(frame);
    frame=null;
  }
  function draw(){
    frame=null;
    if(!point||!prefs.follow||!reader()||panel.open||!Drawing.reading()||
      !getSelection().isCollapsed||Exam.visible())return hide();
    const {x,y}=point;
    const el=document.elementFromPoint(x,y);
    const block=el?.closest('.prose,.qtext,.opt,.explanation p');
    if(!block||!viewport.contains(block)||el.closest('input,textarea,select,.model,button:not(.opt)'))return hide();
    // Use actual line boxes, including zoomed math, not a multiple of the font size.
    const range=document.createRange();range.selectNodeContents(block);
    let line=null,best=Infinity;
    for(const r of range.getClientRects()){
      if(!r.width||!r.height)continue;
      const distance=Math.abs((r.top+r.bottom)/2-y);
      if(distance<best){line=r;best=distance;}
    }
    if(!line)return hide();
    const bounds=block.getBoundingClientRect(),view=viewport.getBoundingClientRect();
    const lh=parseFloat(getComputedStyle(block).lineHeight)*(bounds.width/(block.offsetWidth||bounds.width));
    const center=(line.top+line.bottom)/2,h=Math.max(line.height+4,(lh||0)*.94)/2;
    const top=Math.max(view.top,center-h),bottom=Math.min(view.bottom,center+h);
    if(bottom<=top)return hide();
    const left=Math.max(view.left+1,bounds.left-12),right=Math.min(view.right-1,bounds.right+12);
    if(right<=left)return hide();
    place(band,left-view.left,top-view.top,right-left,bottom-top,view.width,view.height,view.left,view.top,lastScroll===viewport.scrollTop);
    lastScroll=viewport.scrollTop;
    shine(band,x-left);
  }
  function schedule(){
    if(point&&frame==null)frame=requestAnimationFrame(draw);
  }
  document.addEventListener('pointermove',e=>{
    if(!prefs.follow||e.buttons||e.pointerType==='touch'||!viewport.contains(e.target)){
      if(point)hide();return;
    }
    point={x:e.clientX,y:e.clientY};schedule();
  },{passive:true});
  viewport.addEventListener('scroll',schedule,{passive:true});
  for(const event of ['pointerdown','pointercancel','keydown'])document.addEventListener(event,hide,true);
  for(const event of ['blur','resize'])window.addEventListener(event,hide);
  viewport.addEventListener('pointerleave',hide);
  new MutationObserver(()=>{if(document.querySelector('#panel[open]')){hide();hideTime();}})
    .observe(document.getElementById('panel'),{attributes:true,attributeFilter:['open']});
  function commit(next){
    const changed=prefs.line!==next.line||prefs.gap!==next.gap;
    if(reader()){Drawing.end();snapshot();}
    st.readingPrefs=parse(next);render();
    if(reader()){
      Drawing.paint();
      if(changed){restore();if(st.route==='book')Marks.mount();snapshot();}
    }
    save(true);
  }
  function open(){
    if(Exam.visible())return;
    hide();Drawing.end();
    const slider=(id,title,min,max)=>`<div class="readerAdjust"><label for="${id}">${title}</label><input id="${id}" type="range" min="${min}" max="${max}" step="1"><output for="${id}"></output></div>`;
    show(`<form id="readingForm"><h2>阅读辅助</h2>
      <div class="readingSample"><span>把鼠标移到想读的那一行。</span><span class="inFocus">玻璃阅读尺会跟着你换行。</span><span>按住鼠标就能选字，松开后继续读。</span><i class="sampleLens" aria-hidden="true" hidden></i></div>
      <label class="readingCheck"><input type="checkbox" id="showTips">显示讲义重点提示</label><label class="readingCheck"><input type="checkbox" id="trackLine">跟随鼠标聚焦当前行</label>
      ${slider('readerShade','遮罩',0,3)}
      ${slider('readerSpace','行距',-2,4)}
      ${slider('readerLetter','字距',0,5)}
      <p class="readingSmall">仅调整当前课程库的正文和题干。画过笔迹的段落保留原间距，擦除后跟随新设置。</p>
      <div class="foot"><button type="reset" class="link">恢复默认</button><button type="submit" class="primary">完成</button></div></form>`);
    const form=$('#readingForm'),follow=$('#trackLine'),shade=$('#readerShade'),space=$('#readerSpace'),letters=$('#readerLetter');
    const draft=()=>parse({follow:follow.checked,shade:+shade.value,line:+space.value,gap:+letters.value});
    const describe=(el,text)=>{
      el.nextElementSibling.value=text;el.setAttribute('aria-valuetext',text);
    };
    function update(){
      const p=draft(),preview=form.querySelector('.readingSample');
      setSpace(preview,p);
      preview.classList.toggle('following',p.follow);
      glass(lens,p.shade);
      layout();
      shade.disabled=!p.follow;
      describe(shade,p.follow?['无','浅','中','深'][p.shade]:'关闭');
      describe(space,p.line?leading(p.line)+' 倍':'默认');
      describe(letters,p.gap?'+'+p.gap*2+'%':'默认');
    }
    function init(p){
      $('#showTips').checked=ReadingTips.enabled;follow.checked=p.follow;shade.value=p.shade;space.value=p.line;letters.value=p.gap;update();
    }
    const sample=form.querySelector('.readingSample');
    const lens=sample.querySelector('.sampleLens');
    function layout(){
      if(!follow.checked){lens.hidden=true;return;}
      const row=sample.querySelector('.inFocus');
      const current=row.offsetHeight?row:sample.children[1];
      place(lens,5,current.offsetTop,sample.clientWidth-10,current.offsetHeight,sample.clientWidth,sample.clientHeight);
    }
    const sizing=new ResizeObserver(layout);
    sizing.observe(sample);
    panel.addEventListener('close',()=>sizing.disconnect(),{once:true});
    function previewLine(line,x){
      if(!line.classList.contains('inFocus')){
        sample.querySelector('.inFocus')?.classList.remove('inFocus');
        line.classList.add('inFocus');
      }
      layout();shine(lens,x);
    }
    sample.onpointermove=e=>{
      if(follow.checked&&e.target.matches('span'))previewLine(e.target,e.clientX-sample.getBoundingClientRect().left);
    };
    sample.onpointerleave=()=>previewLine(sample.children[1],sample.clientWidth*.32);
    init(prefs);
    form.oninput=update;
    form.onreset=e=>{e.preventDefault();init(parse());};
    form.onsubmit=e=>{e.preventDefault();ReadingTips.toggle($('#showTips').checked);commit(draft());Panels.dismiss();};
  }
  return {position,render,anchorInk,open,hide,commit,parse,leading,tracking};
})();
