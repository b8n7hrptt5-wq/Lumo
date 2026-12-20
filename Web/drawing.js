'use strict';
const Drawing = (() => {
  const types={read:'划读',pencil:'铅笔',mark:'荧光笔',laser:'激光笔',erase:'橡皮擦',undo:'撤销',redo:'重做',clear:'清空本页笔迹'};
  const palette=['#252f43','#2773de','#f4514b','#ffcf27','#31bc85','#9b68ed'];
  const names=['墨色','蓝','红','黄','绿','紫'];
  let mode='read', open=false, strokes, active, undo=[], redo=[], saved, prefs=Stroke.preferences();
  let confirming=false,revision=0;
  const lasers=new Map();
  const svgNS='http://www.w3.org/2000/svg';
  const surface=()=>document.querySelector('#scroll');
  const blockFor=id=>{
    if(typeof id!=='string'||!/^[A-Za-z0-9_-]+$/.test(id))return;
    const root=surface();
    return (root?.querySelector?root:document).querySelector('[data-block="'+id+'"]');
  };
  // Layout may settle after paint (a picture loads or a folded answer opens).
  // Only observe blocks with ink. Ignore the observer's initial delivery so a
  // repaint cannot schedule itself again with the same dimensions.
  const measured=new Map();
  const reflowed=new WeakMap();
  let repaint;
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
    if(repaint!=null||!entries.some(({target:b})=>{
      const old=measured.get(b);
      return old&&(b.offsetWidth!==old.width||b.offsetHeight!==old.height);
    }))return;
    repaint=requestAnimationFrame(()=>{repaint=null;paint();});
  });
  function watch(b){
    if(!observer||measured.has(b))return;
    measured.set(b,{width:b.offsetWidth,height:b.offsetHeight});observer.observe(b);
  }
  function line(block,s,preview) {
    if(!preview)watch(block);
    let layer=preview?preview.get(block):block.querySelector(':scope > .ink');
    if(!layer){
      layer=document.createElementNS(svgNS,'svg');
      layer.classList.add('ink');
      layer.setAttribute('aria-hidden','true');
      block.append(layer);
      if(preview)preview.set(block,layer);
    }
    const l=document.createElementNS(svgNS,'polyline');
    l.setAttribute('fill','none');
    l.setAttribute('stroke',typeof s.c==='string'&&/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(s.c)?s.c:palette[1]);
    l.setAttribute('opacity',Number.isFinite(s.o)&&s.o>=0&&s.o<=1?s.o:1);
    l.setAttribute('stroke-linejoin','round');
    l.setAttribute('stroke-linecap','round');
    l.setAttribute('stroke-width',Number.isFinite(s.w)&&s.w>0?s.w:2.4);
    layer.append(l);
    return l;
  }
  function trace(l,b,s){
    const w=b.offsetWidth,h=b.offsetHeight;
    l.setAttribute('points',s.points.map(([x,y])=>x*w+','+y*h).join(' '));
  }
  // An archived lesson may use the same block IDs as the live one. Neither
  // the resize observer nor the live undo/eraser caches may own these layers.
  const previews=new WeakMap();
  function readonly(root,records){
    if(!root?.querySelectorAll||root===document)return 0;
    const main=surface();
    if(main&&(root===main||main.contains?.(root)||root.contains?.(main)))return 0;
    for(const layer of previews.get(root)?.values()||[])layer.remove();
    const layers=new Map(),blocks=new Map();
    previews.set(root,layers);
    if(!Array.isArray(records)||!records.length)return 0;
    for(const el of root.querySelectorAll('[data-block]')){
      const id=el.dataset.block;
      blocks.set(id,blocks.has(id)?null:el);
    }
    let count=0;
    for(const s of records){
      const b=blocks.get(s?.id);
      if(!b||!Array.isArray(s?.points)||!s.points.length||
         !s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))continue;
      if(!b.offsetWidth||!b.offsetHeight){count++;continue;}
      const paths=s.span&&globalThis.InkAnchor?.segments(b,s);
      if(paths&&!paths.length)continue;
      count++;
      for(const points of paths||[s.points])trace(line(b,s,layers),b,{points});
    }
    return count;
  }
  // An outline drawn across several lines must keep the original line breaks.
  // Straight marks use InkAnchor instead, so their text is free to reflow.
  const originalWidths=new WeakMap();
  function fitInk(root){
    if(!root?.querySelectorAll)return;
    const locked=new Set();
    for(const s of strokes||[]){
      if(s.span)continue;
      const b=blockFor(s.id);
      if(!b?.matches?.('.prose')||locked.has(b)||!b.offsetWidth)continue;
      locked.add(b);
      const w=originalWidths.get(b)||(s.column>=120&&s.column<=2000?s.column:b.offsetWidth);
      originalWidths.set(b,w);
      const space=b.parentElement.clientWidth;
      b.dataset.inkWidth='';b.style.width=w+'px';
      b.style.zoom=String(Math.min(1,space/w)||1);
    }
    for(const b of root.querySelectorAll('[data-ink-width]'))if(!locked.has(b)){
      delete b.dataset.inkWidth;b.style.removeProperty('width');b.style.removeProperty('zoom');originalWidths.delete(b);
    }
  }
  function paint(){
    if(repaint!=null){cancelAnimationFrame(repaint);repaint=null;}
    observer?.disconnect();measured.clear();
    globalThis.ReaderFocus?.anchorInk?.(strokes||[]);
    nib();
    const root=surface();
    fitInk(root);
    (root?.querySelectorAll?root:document).querySelectorAll('.ink').forEach(n=>n.remove());
    for(const s of [...(strokes||[]),...lasers.keys()]){
      const b=blockFor(s.id);
      if(!b)continue;
      watch(b);
      if(!b.offsetWidth||!b.offsetHeight)continue;
      const paths=s.span&&globalThis.InkAnchor?.segments(b,s);
      if(paths){
        reflowed.set(s,paths);
        for(const points of paths)trace(line(b,s),b,{points});
      }else{
        reflowed.delete(s);
        const l=line(b,s);
        trace(l,b,s);
        if(lasers.has(s))lasers.get(s).line=l;
      }
    }
    if(active && active.kind!=='erase'){
      active.l=line(active.b,active.s);
      trace(active.l,active.b,active.s);
    }
  }
  const profile=()=>typeof st==='undefined'?null:st;
  const pens=['pencil','mark','laser'];
  const laserColor='#ff3c35';
  const inkColor=()=>mode==='laser'?laserColor:palette[prefs[mode+'Color']];
  const buttons=dock=>Array.from(dock.querySelectorAll?.('#pens button:not(:disabled)')||[]);
  function nib(){
    if(mode==='read')return;
    const zoom=(Number(profile()?.zoom)||100)/100;
    const r=mode==='erase'?7:Math.max(1.2,Math.min(29,prefs[mode]*zoom/2));
    const center=Math.ceil(r)+2,span=center*2;
    const c=inkColor()||'#868e9a';
    const cursor='<svg xmlns="http://www.w3.org/2000/svg" width="'+span+'" height="'+span+'"><circle cx="'+center+'" cy="'+center+'" r="'+r+'" fill="'+c+'" fill-opacity=".42" stroke="'+c+'"/></svg>';
    document.body.style.setProperty('--nib','url("data:image/svg+xml,'+encodeURIComponent(cursor)+'") '+center+' '+center+', crosshair');
  }
  function tools(items){
    return items.map(k=>{
      const title=types[k]+(k==='laser'?' · '+prefs.seconds+' 秒':'')+(pens.includes(k)?' · 停笔半秒拉直':'');
      const action=['undo','redo','clear'].includes(k);
      const shortcut=k==='undo'?'Meta+Z':k==='redo'?'Meta+Shift+Z':'';
      const label=k==='clear'?'<svg class="shape" width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 6H21M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17"/></svg>':icon(k);
      return '<button title="'+title+(k==='undo'?' ⌘Z':k==='redo'?' ⇧⌘Z':'')+'" aria-label="'+types[k]+'" data-pen="'+k+
        '" class="'+(mode===k?'active':'')+'"'+(action?'':' aria-pressed="'+(mode===k)+'"')+
        (shortcut?' aria-keyshortcuts="'+shortcut+'"':'')+(disabled(k)?' disabled':'')+'>'+label+'</button>';
    }).join('');
  }
  function latestLaser(){
    let last;
    for(const [stroke,entry] of lasers)if(entry.after===revision)last=stroke;
    return last;
  }
  function disabled(k){
    return k==='undo'?!undo.length&&!latestLaser():k==='redo'?!redo.length:k==='clear'?!strokes?.length&&!lasers.size:false;
  }
  function updateHistory(){
    const dock=document.querySelector('#dock');
    if(!dock||!open)return;
    for(const key of ['undo','redo','clear']){
      const node=dock.querySelector?.('[data-pen="'+key+'"]');
      if(node)node.disabled=disabled(key);
    }
  }
  function choices(){
    if(!pens.includes(mode))return '';
    const button=(key,n,title,selected,html)=>'<button title="'+title+'" aria-label="'+title+'" aria-pressed="'+selected+'" data-'+key+'="'+n+'" class="'+(selected?'picked':'')+'">'+html+'</button>';
    const sizes=Stroke.ranges[mode].map((n,i)=>button('width',n,types[mode]+' · '+['细','中','粗'][i]+' '+n+' 点',prefs[mode]===n,
      '<span class="nibSample" style="--thickness:'+(mode==='pencil'?n:n*.62)+'px"></span>')).join('');
    const tail=mode==='laser'?Stroke.ranges.seconds.map(n=>button('seconds',n,'激光保留 '+n+' 秒',prefs.seconds===n,n+' 秒')).join(''):
      palette.map((c,i)=>button('color',i,i===0?names[i]:names[i]+'色',prefs[mode+'Color']===i,'<i style="--color:'+c+'"></i>')).join('');
    return '<div class="inkChoices" role="group" aria-label="'+types[mode]+'设置">'+sizes+'<span class="sep"></span>'+tail+'</div>';
  }
  function confirmBar(){
    const what=profile()?.route==='quiz'?'本单元练习（含解析）':'本单元正文';
    const count=strokes.length;
    return '<div class="inkConfirm" role="group" aria-label="确认清页"><span role="status">'+
      (count?'清空'+what+'的 '+count+' 笔？':'清除本页临时激光线？')+
      '</span><button data-clear="cancel">取消</button><button data-clear="confirm">清空</button></div>';
  }
  // The same local calendar day selects the same drawing in both locations.
  const basicNames=['放大镜','猫咪','耳机','读书','笔记本电脑','画图','望远镜','飞行员','化学实验','几何','星空阅读'];
  function portraitId(d=new Date()){
    const chosen=globalThis.Keepsakes?.selected();
    if(chosen)return chosen;
    if(Number.isInteger(st.buddy)&&st.buddy<0&&-st.buddy<=basicNames.length)return st.buddy;
    const n=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
    return -1-((n%basicNames.length+basicNames.length)%basicNames.length);
  }
  function portrait(d=new Date(),id=portraitId(d)){
    const set=[-10,'cat','headphones',-97,'laptop',-187,'telescope','pilot','chemist','geometry','starreader'];
    const item=id>0?'friend-'+id:set[-id-1];
    return typeof item==='number'?'--who:'+item+'px':'--who:center;--portrait:url(assets/'+item+'.svg);--portrait-size:90% auto';
  }
  function toolbar(focus){
    const dock=document.querySelector('#dock');
    if(!dock)return;
    if(open)globalThis.ReaderFocus?.hide?.();
    if(!dock.firstElementChild){
      dock.innerHTML='<button id="artist" title="书写工具 ⌘B" aria-keyshortcuts="Meta+B" aria-label="书写工具"><span style="'+portrait()+'"></span></button><div class="trayAnchor"></div>';
    }
    dock.firstElementChild.setAttribute('aria-expanded',String(open));
    dock.lastElementChild.innerHTML=
      (open?'<div id="pens" role="toolbar" aria-label="书写工具">'+(confirming?confirmBar():
        '<div class="inkTools">'+tools(['read','pencil','mark','laser','erase'])+'<span class="sep"></span>'+tools(['undo','redo','clear'])+'</div>'+choices())+'</div>':'');
    dock.onclick=e=>{
      const k=e.target.closest('button');
      if(!k||k.disabled||document.querySelector('#dock')!==dock||dock.contains&&!dock.contains(k))return;
      const {pen,color,width,seconds,clear}=k.dataset;
      const keyed=e.detail===0;
      if(k.id==='artist'){toggle(keyed);return;}
      if(confirming){
        if(clear==='confirm')clearPage();
        else cancelClear();
        return;
      }
      end();
      if(pen==='undo'||pen==='redo'){
        change(pen);
        if(keyed&&disabled(pen))dock.querySelector?.(pen==='undo'?'[data-pen="redo"]':'[data-pen="undo"]')?.focus();
        return;
      }
      if(pen==='clear'){requestClear();return;}
      if(['read','erase',...pens].includes(pen)){
        mode=pen;toolbar(keyed?'[data-pen="'+pen+'"]':null);return;
      }
      if(!pens.includes(mode))return;
      const [attr,value,key]=color!=null?['color',color,mode+'Color']:width!=null?['width',width,mode]:['seconds',seconds,'seconds'];
      if(!Stroke.ranges[key]?.includes(Number(value))||attr==='seconds'&&mode!=='laser'||value==='')return;
      prefs[key]=Number(value);
      if(profile()){profile().penPrefs={...prefs};saved();}
      toolbar(keyed?'[data-'+attr+'="'+Number(value)+'"]':null);
    };
    dock.onkeydown=e=>{
      if(e.isComposing||e.metaKey||e.altKey||e.ctrlKey||!open)return;
      const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'];
      if(!keys.includes(e.key))return;
      const items=buttons(dock),from=items.indexOf(e.target);
      if(!items.length)return;
      const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
      const next=e.key==='Home'?0:e.key==='End'?items.length-1:from<0?0:(items.length+from+delta)%items.length;
      e.preventDefault();e.stopPropagation();items[next].focus();
    };
    document.body.classList.toggle('drawing',mode!=='read');
    nib();
    if(focus)dock.querySelector?.(focus)?.focus({preventScroll:true});
    globalThis.PenGlass?.connect();
  }
  function toggle(keyed=false){
    end();document.querySelector('#toast').className='';
    if(open)globalThis.Surfaces?.fold(document.querySelector('#pens'));
    else globalThis.Surfaces?.stop('pens');
    open=!open;confirming=false;
    if(!open)mode='read';
    toolbar(keyed?(open?'[data-pen="read"]':'#artist'):null);
    if(open)document.querySelector('#pens')?.classList?.add('inkOpening');
  }
  function change(direction){
    if(direction!=='undo'&&direction!=='redo'||confirming)return;
    if(direction==='undo'&&active?.kind==='laser'){
      clearTimeout(active.timer);active.l?.remove();active=null;return;
    }
    if(direction==='undo'&&active&&(active.kind==='erase'?!active.changed:!active.s.points.length)){
      end();return;
    }
    const laser=direction==='undo'&&!active&&latestLaser();
    if(laser){
      const entry=lasers.get(laser);
      clearTimeout(entry.timer);entry.line?.remove();lasers.delete(laser);updateHistory();return;
    }
    end();
    const [a,b]=direction==='undo'?[undo,redo]:[redo,undo];
    if(!a.length)return;
    revision++;b.push([...strokes]);strokes.splice(0,strokes.length,...a.pop());paint();saved();updateHistory();
  }
  function clearLasers(){
    for(const entry of lasers.values()){clearTimeout(entry.timer);entry.line?.remove();}
    lasers.clear();
  }
  function requestClear(){
    end();
    if(!strokes||disabled('clear')||confirming)return;
    confirming=true;open=true;toolbar('[data-clear="cancel"]');
  }
  function cancelClear(){
    confirming=false;
    toolbar(disabled('clear')?'[data-pen="'+mode+'"]':'[data-pen="clear"]');
  }
  function clearPage(){
    if(!confirming)return;
    clearLasers();
    if(strokes.length){checkpoint();strokes.length=0;saved();}
    paint();cancelClear();
  }
  document.addEventListener('keydown',e=>{
    if(!confirming||e.key!=='Escape'||e.isComposing||document.querySelector('#panel')?.open)return;
    e.preventDefault();e.stopImmediatePropagation();cancelClear();
  },true);
  function checkpoint(){revision++;undo.push([...strokes]);if(undo.length>60)undo.shift();redo=[];}
  function snap(a) {
    const rect=a.b.getBoundingClientRect();
    a.s.points=Stroke.straighten([a.s.points[0],a.tip],rect.width,rect.height);
    trace(a.l,a.b,a.s);
  }
  function hold(a,x,y) {
    // Ignore micro-movements relative to the last timer restart, not the last sample.
    if(a.origin && Math.hypot(x-a.origin.x,y-a.origin.y)<=Stroke.jitter)return;
    clearTimeout(a.timer);
    a.origin={x,y};
    a.deadline=performance.now()+Stroke.holdMs;
    a.timer=setTimeout(()=>settle(a),Stroke.holdMs);
  }
  function settle(a){
      if(a!==active || !a.b.isConnected)return;
      const [x0,y0]=a.s.points[0], rect=a.b.getBoundingClientRect();
      const distance=Math.hypot((a.tip[0]-x0)*rect.width,(a.tip[1]-y0)*rect.height);
      if(distance<Stroke.minLength && a.travel>Stroke.jitter)return;
      if(distance>=Stroke.minLength&&!Stroke.lineLike(a.s.points,rect.width,rect.height))return;
      a.straight=true;
      if(distance>=Stroke.minLength)snap(a);
    }
  const blocked=()=>document.querySelector('#panel')?.open||document.querySelector('#examRoom')?.open;
  function move(e){
    if(!active||e.pointerId!==active.pointerId)return;
    if(blocked()||!active.b.isConnected){end();return;}
    const {b,l,s}=active,rect=b.getBoundingClientRect();
    const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
    if(active.kind==='erase'){
      // Pointer-up repeats the last hit. A tap must erase one stroke, not
      // whichever other line happens to lie directly underneath it as well.
      if(active.erased&&Math.hypot(e.clientX-active.erased.x,e.clientY-active.erased.y)<1)return;
      active.erased={x:e.clientX,y:e.clientY};
      const idx=strokes.findLastIndex(st=>{
        const el=blockFor(st.id); if(!el)return false;
        const rec=el.getBoundingClientRect();
        return (reflowed.get(st)||[st.points]).some(points=>
          Stroke.hit(points,rec,e.clientX,e.clientY,8+st.w*rec.width/(2*(el.offsetWidth||1))));
      });
      if(idx>=0){if(!active.changed)checkpoint();active.changed=true;strokes.splice(idx,1);paint();}
      return;
    }
    if(!rect.width||!rect.height)return;
    // WebKit may defer timers when another window covers the lesson.
    // A release arriving before the timer callback still completes a held line.
    if(!active.straight&&performance.now()>=active.deadline)settle(active);
    active.tip=[+x.toFixed(6),+y.toFixed(6)];
    if(active.straight){snap(active);return;}
    active.travel=Math.max(active.travel,Math.hypot(active.x-e.clientX,active.y-e.clientY));
    hold(active,e.clientX,e.clientY);
    const last=s.points.at(-1);
    if(last && Math.hypot((x-last[0])*rect.width,(y-last[1])*rect.height)<1)return;
    s.points.push([+x.toFixed(5),+y.toFixed(5)]);
    if(!last)s.points.push([x+0.0001,y]);
    trace(l,b,s);
  }
  function end(){
    if(!active)return;
    const {l,s,changed,kind,timer}=active;
    clearTimeout(timer);
    if(kind!=='erase'&&!s.points.length)l?.remove();
    else if(kind==='laser'){
      const entry={line:l,after:revision};
      lasers.set(s,entry);
      entry.timer=setTimeout(()=>{
        entry.line?.remove();lasers.delete(s);
        if(confirming&&disabled('clear'))cancelClear();else updateHistory();
      },prefs.seconds*1000);
    } else if(kind!=='erase'){
      if(active.straight&&(kind==='mark'||kind==='pencil'))globalThis.InkAnchor?.capture(active.b,s);
      if(!s.span&&active.b.matches?.('.prose'))s.column=active.b.offsetWidth;
      checkpoint();strokes.push(s);saved();
    } else if(changed)saved();
    active=null;updateHistory();
  }
  let suppress=false;
  document.addEventListener('pointerdown',e=>{
    suppress=false;
    if(blocked())return;
    if(confirming){
      if(!e.target.closest('#dock'))cancelClear();
      return;
    }
    if(active||mode==='read'||!e.isPrimary||e.button!==0)return;
    if(e.target.closest('input,textarea,select,.refOptions label,summary,button:not(.opt)'))return;
    const b=e.target.closest('[data-block]');
    const root=surface();
    if(!b||root?.contains&&!root.contains(b))return;
    e.preventDefault();e.stopPropagation();suppress=true;
    const id=b.dataset.block;
    const s={id,created:Date.now(),points:[],w:prefs[mode],o:mode==='mark'?.36:mode==='laser'?.57:1,c:inkColor()};
    if(mode==='pencil'||mode==='mark')Object.assign(s,Stroke.rhythm(strokes,id,document.querySelector('#scroll')?.dataset));
    active={b,s,l:mode==='erase'?null:line(b,s),kind:mode,
      pointerId:e.pointerId,x:e.clientX,y:e.clientY,travel:0};
    if(e.isTrusted)b.setPointerCapture(e.pointerId);move(e);
  },true);
  document.addEventListener('pointermove',move);
  function finishEvent(e){
    if(!active||e.pointerId!==active.pointerId)return;
    if(e.type==='pointerup')move(e);
    end();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,finishEvent);
  window.addEventListener('blur',end);
  document.addEventListener('click',e=>{if(suppress&&e.detail){suppress=false;if(e.target.closest?.("#dock"))return;e.preventDefault();e.stopPropagation();}},true);
  function mount(data,save){
    end();clearLasers();confirming=false;suppress=false;
    prefs=Stroke.preferences(profile()?.penPrefs);
    active=null;undo=[];redo=[];revision=0;open=false;mode='read';strokes=data;saved=save;
    document.body.classList.remove('drawing');toolbar();paint();
  }
  return {portrait,portraitId,basicNames,mount,toggle,paint,change,end,requestClear,readonly,reading:()=>mode==='read'&&!confirming,close:()=>{if(open)toggle();}};
})();
