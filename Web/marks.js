'use strict';
// Keep bookmarks outside the course DOM. UTF-16 offsets are relative to the
// block's own text, without tool buttons, SVG ink, or note markers.
const Marks=(()=>{
  const key='luma-marks',maxQuote=2400;
  let owner=null,blocks=[],byId=new Map(),drawn=[],pointer=false,button=null,
      timer,overlay,frame,serial=0;
  function valid(m){
    return !!m&&typeof m.id==='string'&&/^[0-9a-z]{1,64}$/.test(m.id)&&
      typeof m.block==='string'&&m.block.length<=240&&Number.isSafeInteger(m.start)&&m.start>=0&&
      typeof m.quote==='string'&&m.quote.length<=maxQuote&&m.quote.trim()!==''&&Number.isFinite(m.created);
  }
  function list(rec){return Array.isArray(rec?.marks)?rec.marks.filter(valid):[];}
  function enabled(){
    return !!owner&&owner===u&&st.route==='book'&&!panel.open&&!Exam.visible()&&Drawing.reading();
  }
  function describe(el){
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    let node,raw='';
    const spans=[];
    while((node=walker.nextNode())){
      if(!node.data.length||node.parentElement.closest('button,svg,.ink,[hidden]'))continue;
      spans.push({node,at:raw.length});raw+=node.data;
    }
    return {el,id:el.dataset.block,raw,spans};
  }
  const selector='.sc .prose[data-block],.sc .sub[data-block]';
  function populate(elements,blocks,byId){
    for(const el of elements){
      if(el.closest('.explain,.explanation,[hidden]'))continue;
      const b=describe(el);
      if(!b.raw.length)continue;
      byId.set(b.id,byId.has(b.id)?-1:blocks.length);blocks.push(b);
    }
  }
  function index(){
    if(!blocks.length)populate(page.querySelectorAll?.(selector)??$$(selector),blocks,byId);
  }
  function textRange(b,start,end){
    const a=b.spans.find(s=>s.at+s.node.data.length>start);
    const z=b.spans.find(s=>s.at+s.node.data.length>=end);
    if(!a?.node.isConnected||!z?.node.isConnected)return;
    const r=document.createRange();
    r.setStart(a.node,start-a.at);
    r.setEnd(z.node,end-z.at);
    return r;
  }
  // Never follow a changed source by fuzzy matching; an old quote remains
  // readable in Favorites but is not painted on any other text.
  function resolve(m,items=blocks,ids=byId){
    let i=ids.get(m.block),start=m.start,left=m.quote;
    if(i==null||i<0||m.trail!=null&&!Array.isArray(m.trail))return;
    const ranges=[];
    while(left.length){
      const b=items[i++];
      if(!b||ids.get(b.id)!==i-1||start>=b.raw.length)return;
      if(m.trail&&m.trail[ranges.length]!==b.id)return;
      const n=Math.min(left.length,b.raw.length-start);
      if(b.raw.slice(start,start+n)!==left.slice(0,n))return;
      const r=textRange(b,start,start+n);
      if(!r)return;
      ranges.push(r);
      left=left.slice(n);start=0;
      if(left.length){
        if(!left.startsWith('\n')||left.length===1)return;
        left=left.slice(1);
      }
    }
    return ranges.length&&(!m.trail||ranges.length===m.trail.length)?ranges:null;
  }
  // Build a separate index for the mounted archive. Do not replace highlights,
  // selections, or pointers belonging to the active course.
  function readonly(root,marks){
    if(!root?.querySelectorAll||!Array.isArray(marks)||!marks.length)return [];
    const items=[],ids=new Map(),out=[];
    populate(root.querySelectorAll(selector),items,ids);
    for(const item of marks){
      if(!valid(item))continue;
      const ranges=resolve(item,items,ids);
      if(ranges)out.push({id:item.id,ranges});
    }
    return out;
  }
  function selected(){
    const sel=getSelection();
    if(!sel||sel.rangeCount!==1||sel.isCollapsed)return;
    const r=sel.getRangeAt(0);
    // Selection endpoints must belong to the lesson. Hidden answers and
    // non-prose objects are never copied into a saved quote.
    const inside=n=>(n.nodeType===1?n:n.parentElement)?.closest('.sc');
    if(!inside(r.startContainer)||!inside(r.endContainer))return;
    index();
    const found=[];
    let size=0;
    for(const b of blocks){
      if(!r.intersectsNode(b.el))continue;
      let start,end;
      for(const {node,at} of b.spans){
        if(!r.intersectsNode(node))continue;
        const i=r.startContainer===node?r.startOffset:0;
        const j=r.endContainer===node?r.endOffset:node.data.length;
        if(j<=i)continue;
        start??=at+i;end=at+j;
      }
      if(start===undefined)continue;
      size+=end-start+(found.length?1:0);
      if(size>maxQuote){toast('一次最多标记 2400 字，请分段划读。');return;}
      found.push({start,id:b.id,words:b.raw.slice(start,end)});
    }
    if(!found.length)return;
    const quote=found.map(x=>x.words).join('\n');
    if(!quote.trim())return;
    const item={block:found[0].id,start:found[0].start,quote};
    if(found.length>1)item.trail=found.map(x=>x.id);
    const ranges=resolve(item);
    if(!ranges)return;
    const old=drawn.find(m=>m.item.block===item.block&&m.item.start===item.start&&m.item.quote===item.quote)?.item;
    return {item:old||item,ranges};
  }
  function repaint(){
    frame=undefined;
    if(!overlay)return;
    const fragments=document.createDocumentFragment();
    for(const {ranges} of drawn)for(const r of ranges){
      const box=r.getBoundingClientRect();
      if(box.bottom<0||box.top>innerHeight)continue;
      for(const rect of r.getClientRects()){
        const span=document.createElement('i');
        Object.assign(span.style,{top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px'});
        fragments.append(span);
      }
    }
    overlay.replaceChildren(fragments);
  }
  function paint(){
    const marks=list(owner);
    if(marks.length)index();
    drawn=[];
    for(const item of marks){
      const ranges=resolve(item);
      if(ranges)drawn.push({item,ranges});
    }
    if(window.CSS?.highlights&&window.Highlight){
      CSS.highlights.delete(key);
      if(!drawn.length)return;
      const highlight=new Highlight();
      for(const {ranges} of drawn)for(const r of ranges)highlight.add(r);
      highlight.priority=-1;
      CSS.highlights.set(key,highlight);
    }else{
      if(!drawn.length){overlay?.remove();overlay=null;return;}
      if(!overlay){
        overlay=document.createElement('div');overlay.id='markLayer';
        overlay.setAttribute('aria-hidden','true');document.body.append(overlay);
      }
      repaint();
    }
  }
  function hide(){
    clearTimeout(timer);button?.remove();button=null;document.querySelectorAll('.labChoose').forEach(el=>el.remove());
  }
  function expire(){clearTimeout(timer);timer=setTimeout(hide,3000);}
  function remove(rec,id){
    if(!Array.isArray(rec?.marks))return;
    rec.marks=rec.marks.filter(m=>m?.id!==id);
    if(rec===owner)paint();
    save(true);
  }
  function commit(item){
    hide();
    if(!enabled())return;
    if(item.id){remove(owner,item.id);return;}
    if(!resolve(item))return;
    if(!Array.isArray(owner.marks))owner.marks=[];
    owner.marks.push({...item,id:Date.now().toString(36)+(++serial).toString(36),created:Date.now()});
    getSelection()?.removeAllRanges();
    paint();save(true);
  }
  function offer(info){
    hide();
    if(!info)return;
    const {item,ranges}=info;
    let target,paragraph;
    for(let n=ranges.length-1;n>=0&&!target;n--){
      const range=ranges[n];
      target=Array.from(range.getClientRects()).reverse().find(r=>r.top<innerHeight&&r.bottom>0&&r.right>0&&r.left<innerWidth);
      if(target)paragraph=range.endContainer?.parentElement?.closest('[data-block]')?.getBoundingClientRect();
    }
    if(!target)return;
    const label=item.id?'移除黄色标记':'标黄并加入收藏';
    const pen=document.createElement('button');
    button=pen;pen.id='markPen';pen.type='button';pen.className='glass';
    pen.setAttribute('aria-label',label);pen.title=label;pen.dataset.mode=item.id?'remove':'add';
    pen.innerHTML=icon(item.id?'erase':'mark');
    document.body.append(pen);
    const size=pen.offsetWidth||34;
    // Avoid covering the unselected words that follow the selection on the same line.
    const right=(paragraph?.right??target.right)+7,left=(paragraph?.left??target.left)-size-7;
    const canRight=right+size<innerWidth-6;
    const x=canRight?right:left>=6?left:Math.max(6,target.right-size);
    const y=canRight||left>=6?(target.top+target.bottom-size)/2:target.top-size-4;
    pen.style.left=Math.min(innerWidth-size-5,x)+'px';
    pen.style.top=Math.max(5,Math.min(innerHeight-size-5,y))+'px';
    pen.onpointerdown=e=>e.preventDefault();
    if(globalThis.ReadingLab && ranges.length===1){
      const choose=document.createElement('button');choose.className='labChoose';choose.textContent='关联模型';
      document.body.append(choose);
      choose.style.left=Math.max(4,Math.min(x-58,page.getBoundingClientRect().right-105))+'px';
      choose.style.top=Math.max(5,Math.min(innerHeight-45,y>53?y-44:y+42))+'px';
      choose.onpointerdown=e=>e.preventDefault();
      choose.onpointerenter=choose.onfocus=()=>clearTimeout(timer);choose.onpointerleave=expire;
      const tip=choose.cloneNode(false);tip.textContent='写提示';document.body.append(tip);
      tip.style.top=Math.max(4,Math.min(innerHeight-44,y>96?y-87:y+84))+'px';
      tip.onpointerdown=choose.onpointerdown;tip.onpointerenter=choose.onpointerenter;tip.onpointerleave=expire;
      tip.onclick=()=>{hide();if(!ReadingLab.author(ranges[0],true))toast('请选择一处不重复的短语。')};
      choose.onclick=()=>{hide();if(!ReadingLab.author(ranges[0]))toast('请选择一处不重复的原句，再关联模型。')};
    }
    const record=owner;
    pen.onclick=()=>{if(button===pen&&record===owner)commit(item);};
    pen.onpointerenter=pen.onfocus=()=>clearTimeout(timer);
    pen.onpointerleave=pen.onblur=expire;
    expire();
  }
  function atPoint(x,y){
    for(let i=drawn.length-1;i>=0;i--){
      for(const r of drawn[i].ranges){
        const box=r.getBoundingClientRect();
        if(x<box.left||x>box.right||y<box.top||y>box.bottom)continue;
        for(const b of r.getClientRects()){
          if(x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)return drawn[i];
        }
      }
    }
  }
  function favorites(){
    const output=[];
    for(const b of books){
      const marks=list(st.units[b.id]);
      marks.sort((a,z)=>z.created-a.created);
      for(const m of marks){
        const section=/^[ba]-(.*)-[0-9]+$/.exec(m.block)?.[1];
        const title=b.sections.find(s=>s.id===section)?.title;
        const context=[b.subject,b.title,title].filter(Boolean).join(' · ');
        const text=m.quote.length>96?Array.from(m.quote).slice(0,96).join('')+'…':m.quote;
        output.push('<div class="markedQuote">'+row('markGo:'+b.id+':'+m.id,text,context,'mark')+
          act('markDelete:'+b.id+':'+m.id,'移除','link unmark')+'</div>');
      }
    }
    return output.length?['<h3>划过的重点</h3>',...output]:[];
  }
  function action(op,id,anchor){
    const rec=st.units[id],m=list(rec).find(m=>m.id===anchor);
    if(!m)return toast('这条标记已移除。');
    if(op==='markDelete'){
      remove(rec,anchor);
      if(panel.open)review(true);
      return;
    }
    if(op!=='markGo')return;
    switchTo(id,'book');
    if(owner!==rec)return;
    const ranges=resolve(m);
    if(!ranges)return toast('原文已变动，无法定位。收藏中的摘录仍然保留。');
    const first=ranges[0].getClientRects()[0];
    if(!first)return;
    const bounds=page.getBoundingClientRect();
    page.scrollTop+=first.top-bounds.top-page.clientHeight*.32;
    if(first.left<bounds.left||first.right>bounds.right)page.scrollLeft+=first.left-bounds.left-24;
    snapshot();progress();save(true);
  }
  function clear(){
    pointer=false;owner=null;blocks=[];byId.clear();drawn=[];
    hide();window.CSS?.highlights?.delete(key);
    overlay?.remove();overlay=null;
    if(frame!==undefined)cancelAnimationFrame(frame);
    frame=undefined;
  }
  function mount(){
    clear();
    if(st.route!=='book')return;
    owner=u;paint();
  }
  document.addEventListener('pointerdown',e=>{
    if(e.target.closest?.('#markPen'))return;
    hide();
    pointer=e.button===0&&enabled()&&!!e.target.closest?.('.sc')&&!e.target.closest?.('button,input,summary,select,.explain,.model');
  },true);
  document.addEventListener('pointerup',e=>{
    if(!pointer)return;
    pointer=false;
    if(!enabled())return;
    if(!getSelection().isCollapsed)offer(selected());
    else offer(atPoint(e.clientX,e.clientY));
  },true);
  document.addEventListener('pointercancel',()=>{pointer=false;});
  document.addEventListener('selectionchange',()=>{
    if(!pointer&&enabled()&&!getSelection().isCollapsed)offer(selected());
  });
  document.addEventListener('keydown',e=>{
    if(button&&e.key==='Escape'){hide();}
  });
  function moved(){
    hide();
    if(overlay&&frame===undefined)frame=requestAnimationFrame(repaint);
  }
  window.addEventListener('blur',()=>{pointer=false;hide();});
  window.addEventListener('resize',moved);
  document.addEventListener('scroll',moved,true);
  return {mount,clear,action,favorites,list,describe,textRange,readonly};
})();
