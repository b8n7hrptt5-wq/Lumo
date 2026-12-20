'use strict';
globalThis.ReadingLab=(()=>{
 const {names,principles}=LabScenes;
 const add=(parent,tag,cls,text)=>{
   const el=document.createElement(tag);el.className=cls||'';if(text!=null)el.textContent=text;parent.append(el);return el;
 };
 function button(parent,label,action,cls){
   const el=add(parent,'button',cls,label);el.type='button';el.onclick=action;return el;
 }
 const patterns=[
  ['物理','area',/速度图下方有一块宽\s*t、高\s*v₀\s*的长方形|(?:x|位移)\s*=\s*v(?:₀|_0)t\s*\+\s*(?:½|1\/2|\\(?:d|t)?frac\{?1\}?\{?2\}?)\s*a\s*t(?:²|\^2)/u],
  ['物理','signed',/横轴下方的速度为负|时间轴下方的面积为负|速度图下的正负面积/u],
  ['物理','slope',/从 O 竖直向下画重力 OB|沿斜面.{0,24}(?:分力|分量|重力).{0,18}(?:sin|正弦)|重力沿斜面.{0,22}(?:正弦|sin)/u],
  ['化学','solution',/c₁\s*V₁\s*=\s*c₂\s*V₂|稀释前后的 n 相同|稀释时谁保持不变/u],
  ['生物','division',/两次分裂各自把谁分开|减数第一次分裂.{0,12}同源染色体分开|减数分裂先分开谁/u]
 ];
 function inferred(subject,rows){
   const links=[];
   for(const [key,id,re] of patterns){
     if(!subject.includes(key))continue;
     const hits=rows.filter(r=>re.test(r.raw));
     if(hits.length===1)links.push({row:hits[0],id});
     else if(hits.length>1){
       const precise=hits.filter(r=>/速度图下方有一块|从 O 竖直|只加水而不损失|两次分裂各自/.test(r.raw));
       if(precise.length===1)links.push({row:precise[0],id});
     }
   }
   return links;
 }
 function identify(rows,a){
   if(typeof a.quote!=='string'||!a.quote.trim())return;
   const match=rows.filter(r=>r.raw.includes(a.quote));
   if(match.some(r=>r.raw.indexOf(a.quote)!==r.raw.lastIndexOf(a.quote)))return;
   if(match.length!==1)return;
   const row=match[0],pos=row.raw.indexOf(a.quote);
   if(a.block && a.block!==row.block || a.before && !row.raw.slice(0,pos).endsWith(a.before) ||
      a.after && !row.raw.slice(pos+a.quote.length).startsWith(a.after))return;
   return row;
 }
 let root,dock,body,stage,origin,active,current,options,adapters,serial=0,full=false,narrow=false,observer;
 let overlay,lastFail,savedSpot,frame,dispose,ratio=.44,height=.5,states=new Map(),catalog=new Map();
 const rect=el=>el.getBoundingClientRect();
 const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
 let exitPanel=null,entryMotion=null,resizeMotion=null;
 reduceMotion.addEventListener('change',()=>{
   if(!reduceMotion.matches)return;
   entryMotion?.cancel();resizeMotion?.cancel();exitPanel?.remove();exitPanel=null;
 });
 function slideIn(){
   exitPanel?.remove();exitPanel=null;
   if(reduceMotion.matches||!dock.animate)return;
   const el=dock;
   const motion=entryMotion=el.animate([{opacity:.16,translate:narrow?'0 18px':'22px 0'},{opacity:1,translate:'0 0'}],
     {duration:285,easing:'cubic-bezier(.19,.82,.24,1)'});
   const cancel=()=>motion.cancel();
   el.addEventListener('pointerdown',cancel,{once:true,capture:true});
   const clean=()=>{el.removeEventListener('pointerdown',cancel,true);if(entryMotion===motion)entryMotion=null};
   motion.finished.then(clean,clean);
 }
 function retire(){
   exitPanel?.remove();exitPanel=null;
   if(reduceMotion.matches||!dock.animate||document.hidden||!dock.isConnected)return;
   // Only an inert copy of the toolbar and the static drawing remains during dismissal.
   const shell=exitPanel=document.createElement('div');
   shell.className='labRetiring';shell.inert=true;shell.setAttribute('aria-hidden','true');
   const box=rect(dock);
   Object.assign(shell.style,{width:box.width+'px',height:box.height+'px',background:getComputedStyle(dock).backgroundColor});
   add(shell,'strong','',dock.querySelector('.labTitle')?.title||current?.title||'');
   const picture=dock.querySelector('.labPlot,.sketchCanvas');
   if(picture){const copy=picture.cloneNode(true);copy.querySelectorAll('[id]').forEach(e=>e.removeAttribute('id'));shell.append(copy)}
   document.body.append(shell);
   const done=()=>{shell.remove();if(exitPanel===shell)exitPanel=null};
   shell.animate([{opacity:Number(getComputedStyle(dock).opacity)*.82},{opacity:0,translate:narrow?'0 16px':'18px 0'}],
     {duration:185,easing:'ease-out'}).finished.then(done,done);
 }
 const heading=()=>root.querySelector('article')||root;
 function spot(){
   if(!root||!root.isConnected)return;
   const y=rect(root).top+2;
   const node=[...root.querySelectorAll('[data-block],.labText')].find(el=>rect(el).bottom>y);
   if(!node)return;
   const offset=rect(node).top-y;
   if(offset<0 && node.matches('.prose,.labText')){
     const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let t;
     while(t=walker.nextNode()){
       if(!t.length||t.parentElement.closest('svg,button'))continue;
       const r=document.createRange();r.selectNodeContents(t);
       if(rect(r).bottom<=y)continue;
       let lo=0,hi=t.length;
       while(lo<hi){const mid=(lo+hi)>>1;r.setStart(t,mid);r.setEnd(t,mid+1);if(rect(r).bottom<=y)lo=mid+1;else hi=mid}
       if(lo<t.length){r.setStart(t,lo);r.setEnd(t,lo+1);return {node:r,offset:rect(r).top-y}}
     }
   }
   // Between the last glyph and the bottom of a line box, preserve the
   // visible tail. Its offset from the top can exceed the new wrapped height.
   if(offset<0&&node.matches('.prose,.labText'))return {node,offset,tail:rect(node).bottom-y};
   return {node,offset};
 }
 function restoreSpot(s){
   if(!root||!s)return;
   const delta=(s.tail==null?rect(s.node).top-s.offset:rect(s.node).bottom-s.tail)-rect(root).top-2;
   if(Math.abs(delta)>.5)root.scrollTop+=delta;
   savedSpot=spot();
 }
 function updateSpot(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{savedSpot=spot()})}
 function layout(s=spot()){
   if(!dock)return;
   const x=rect(root).left,w=innerWidth-x,h=innerHeight,scale=parseFloat(getComputedStyle(heading()).fontSize)/19*(parseFloat(getComputedStyle(heading()).zoom)||1);
   narrow=w<Math.max(700,760*scale);
   const cap=Math.max(.48,Math.min(.62,1-350*scale/w));
   const fraction=full?1:narrow?height:Math.min(cap,Math.max(320/w,ratio));
   const size=Math.round((narrow?h:w)*fraction);
   dock.classList.toggle('sheetLab',narrow);
   dock.classList.toggle('labFull',full);
   const toggle=dock.querySelector('.labExpand');
   toggle.title=full?(narrow?'上下分屏':'左右分屏'):'放大模型';
   toggle.setAttribute('aria-label',toggle.title);
   dock.style.width=(narrow?w:size)+'px';dock.style.height=(narrow?size:h)+'px';
   if(!full)root.style.setProperty('--labWidth',(narrow?w:w-size)+'px');
   if(!full)root.style.setProperty('--labHeight',(narrow?h-size:h)+'px');
   if(!full)root.classList.add('labSplit');root.inert=full;
   document.body.style.setProperty('--labHeight',(narrow?h-size:h)+'px');
   const handle=dock.querySelector('.labHandle');
   handle.setAttribute('aria-orientation',narrow?'horizontal':'vertical');
   handle.setAttribute('aria-valuenow',Math.round(fraction*100));
   handle.setAttribute('aria-label',narrow?'调整模型高度':'调整模型宽度');
   handle.hidden=full;
   adapters.reflow?.();
   if(!full)restoreSpot(s);
 }
 function resize(){if(dock)layout(savedSpot);else restoreSpot(savedSpot)}
 function resetView(){
   serial++;dispose?.();dispose=null;lastFail=null;
   if(!stage)return;
   for(const v of stage.querySelectorAll('video,audio')){v.pause();v.removeAttribute('src');v.load()}
   stage.querySelector('.model')?.stop?.();stage.replaceChildren();stage=null;
 }
 function close(focus=true){
   if(!dock)return;
   CSS.highlights?.delete("labTerm");
   const s=spot(),old=origin;
   if(focus)retire();entryMotion?.cancel();resizeMotion?.cancel();resizeMotion=null;
   resetView();dock.remove();dock=null;active=null;full=false;
   root.inert=false;root.classList.remove('labSplit');document.body.style.removeProperty('--labHeight');document.body.classList.remove('labShowing');
   root.style.removeProperty('--labWidth');root.style.removeProperty('--labHeight');
   root.querySelectorAll('.labSource').forEach(e=>e.classList.remove('labSource'));
   root.querySelectorAll('.labLink[aria-expanded=true]').forEach(e=>e.setAttribute('aria-expanded','false'));
   adapters.reflow?.();restoreSpot(s);
   if(focus)(old?.isConnected&&rect(old).bottom>0&&rect(old).top<innerHeight?old:root).focus({preventScroll:true});
 }
 function expand(){
   const s=spot();entryMotion?.cancel();resizeMotion?.cancel();full=!full;
   layout(s);
   // Commit the new reading width once. Never scale text or rewrap it on every frame.
   if(!reduceMotion.matches&&body.animate){
     const content=body.querySelector('.labExternal')?dock.querySelector('.labHead'):body;
     const distance=full?-7:7;
     resizeMotion=content.animate([{opacity:.62,translate:narrow?'0 '+distance+'px':distance+'px 0'},{opacity:1,translate:'0 0'}],
       {duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});
   }
 }
 function back(){
   if(full)expand();
   const target=origin?.anchorNode||origin;
   if(!target?.isConnected)return;
   root.scrollTop+=rect(target).top-rect(root).top-Math.min(60,root.clientHeight*.15);
   origin.focus({preventScroll:true});
 }
 function shortcut(e){
   if(!dock||e.key!=='Escape'||document.querySelector('dialog[open]'))return;
   e.preventDefault();e.stopImmediatePropagation();if(full)expand();else close();
 }
 function create(){
   if(dock)return;
   const s=spot();
   dock=add(document.body,'aside','labDock');dock.setAttribute('aria-label','互动模型');
   document.body.classList.add('labShowing');
   const handle=add(dock,'div','labHandle');handle.tabIndex=0;handle.setAttribute('role','separator');
   const toolbar=add(dock,'header','labHead');
   const label=add(toolbar,'div','labTitle');
   const actions=add(toolbar,'div','labWindow');
   function icon(action,cls,path){
     const control=button(actions,'',action,cls);
     const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
     svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
     const line=document.createElementNS(ns,'path');line.setAttribute('d',path);svg.append(line);
     if(cls==='labExpand'){
       const split=document.createElementNS(ns,'path');
       split.setAttribute('d','M6 3.5h12q2.5 0 2.5 2.5v12q0 2.5-2.5 2.5H6q-2.5 0-2.5-2.5V6Q3.5 3.5 6 3.5Z M12 3.5v17');
       svg.append(split);
     }
     control.append(svg);return control;
   }
   const locate=icon(back,'labBack','M9 5 3 11l6 6m-6-6h12a5 5 0 0 1 0 10h-2');
   locate.title='回到原文';locate.setAttribute('aria-label',locate.title);toolbar.prepend(locate);
   const again=icon(()=>{const entry=active;active=null;go(current,entry,origin,current.author)},'labReload','M3.5 10a8.5 8.5 0 1 1 1.6 7M3.5 4v6h6');
   again.title='重置模型';again.setAttribute('aria-label',again.title);again.hidden=true;
   icon(expand,'labExpand','M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5');
   const done=icon(()=>close(),'labClose','M5.5 5.5l13 13m0-13-13 13');
   done.title='关闭模型';done.setAttribute('aria-label',done.title);
   body=add(dock,'div','labBody');
   let drag;
   function adjust(n){
     const limit=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
     if(narrow)height=limit(n,.3,.78);else ratio=limit(n,.3,.62);
     layout(drag?.anchor||spot());
   }
   const persist=()=>adapters.remember?.({ratio,height});
   handle.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();drag={anchor:spot()};handle.setPointerCapture(e.pointerId)};
   handle.onpointermove=e=>{if(drag)adjust(narrow?1-e.clientY/innerHeight:(innerWidth-e.clientX)/(innerWidth-rect(root).left))};
   handle.onlostpointercapture=()=>{drag=null;persist()};
   handle.onkeydown=e=>{
     const d={ArrowUp:1,ArrowLeft:1,ArrowRight:-1,ArrowDown:-1}[e.key];if(!d)return;
     e.preventDefault();e.stopPropagation();adjust((narrow?height:ratio)+d*.035);persist();
   };
   layout(s);slideIn();
 }
 // Capture only the built-in renderer. External HTML, attached files and microphone data stay out.
 function capture(c,item){
   const selected=window.getSelection(),anchor=origin?.anchorNode;
   const excerpt=selected?.anchorNode&&root.contains(selected.anchorNode)?selected.toString().trim():'';
   const quote=(excerpt||anchor?.innerText||c.rows[0]?.raw||c.title).slice(0,500);
   const controls=[...stage.querySelectorAll('input,select')].map(el=>{
     const label=el.closest('label')?.innerText.trim()||el.getAttribute('aria-label')||el.name;
     const value=el.type==='checkbox'?(el.checked?'开':'关'):el.value;
     return label?.includes(value)?label.replace(/\s+/g,' '):[label,value].filter(Boolean).join(' ');
   });
   const state=states.get(c.edition+'/'+c.id+'/'+item.id);
   const t=state?.t??state?.models?.readingLab?.t;
   if(Number.isFinite(t))controls.push('t = '+Number(t.toFixed(2))+' s');
   const values=[...stage.querySelectorAll('.result,output,.counts,.labRule')].map(n=>n.innerText.trim()).filter(Boolean);
   let picture='';
   const svg=stage.querySelector('svg[viewBox]');
   if(svg){
     const copy=svg.cloneNode(true);
     copy.querySelectorAll('script,foreignObject,image,use,style').forEach(n=>n.remove());
     const nodes=[svg,...svg.querySelectorAll('*')],out=[copy,...copy.querySelectorAll('*')];
     if(nodes.length===out.length&&nodes.length<=750){
       out.forEach((n,i)=>{
         const style=getComputedStyle(nodes[i]);
         for(const k of ['fill','stroke','stroke-width','font-size','font-weight','text-anchor','opacity']){
           const value=style.getPropertyValue(k);
           if(!value.includes('url('))n.setAttribute(k,value);
         }
       });
       const serialized=new XMLSerializer().serializeToString(copy);
       if(serialized.length<85000)picture=btoa(unescape(encodeURIComponent(serialized)));
     }
   }
   return {model:item.title,quote,picture,values:[...new Set([...controls,...values])].join('\n').slice(0,650)};
 }
 function go(c,entry,source,author){
   if(dock&&current===c&&entry&&active===entry&&!author){
     if(source)mark(source);
     body.scrollTop=0;dock.querySelector('.labHead button').focus({preventScroll:true});return;
   }
   if(dock){entryMotion?.cancel();resizeMotion?.cancel()}
   resetView();current=c;active=entry;c.author=author;
   create();mark(source||c.trigger);
   body.replaceChildren();body.scrollTop=0;
   const name=dock.querySelector('.labTitle');
   name.replaceChildren();
   dock.querySelector('.labReload').hidden=true;
   if(entry){name.textContent=entry.title;name.title=entry.title}
   else{name.textContent='互动模型';name.removeAttribute('title')}
   const title=add(body,'h2','',entry?.title||(author?'关联模型':c.title));title.tabIndex=-1;
   title.focus({preventScroll:true});
   if(!entry){

     if(author)add(body,'p','labRule','选择一个模型预览，再保存这处关联。');
     for(const item of c.items)button(body,item.title,()=>go(c,item,origin,author),'labOption');
     if(!c.items.length)add(body,'p','labRule',c.error||'这节还没有模型。');
     const tools=add(body,'details','labToolbox');
     add(tools,'summary','','制作与管理');
     tools.open=!!author||!c.items.length;
     if(adapters.sketch&&c.rows.length)button(tools,'制作互动动画',()=>compose(c.id,author),'labOption');
     if(adapters.bind){
       button(tools,'导入模型清单…',async()=>{
         try{if(await adapters.bind()){await refresh();if(dock&&current===c)go(c,null,origin,author)}}catch(e){title.textContent=String(e)}
       },'labOption');
       if(!author)button(tools,'打开本地模型或动画…',async()=>{
         const n=serial;
         try{const d=await adapters.choose();if(n===serial&&d)go(c,{title:d.caption,data:d,id:'temp-'+n},origin)}catch(e){title.textContent=String(e)}
       },'labOption');
     }
     for(const a of c.tips.filter(()=>adapters.save)){
       const row=add(tools,'div','labManage');add(row,'span','',(a.row?'提示 · ':'重新定位 · ')+a.quote);
       button(row,'编辑',()=>editTip(c,a));
       if(author)button(row,'改到所选文字',()=>editTip(c,{...a,...author}));
       button(row,'移除提示',()=>change(c,a.id,null));
     }
     for(const a of c.links.filter(l=>!l.auto&&adapters.save)){
       const row=add(tools,'div','labManage');add(row,'span','',(a.row?'':'重新定位 · ')+a.label);
       if(author)button(row,'改到所选文字',()=>saveLink(c,author,c.items.find(i=>i.id===a.model),a.id));
       button(row,'移除关联',()=>change(c,a.id,null));
     }
     return;
   }
   title.classList.add('labVisuallyHidden');
   if(c.items.length>1||author){
     name.replaceChildren();
     const select=add(name,'select','labSelect');select.setAttribute('aria-label','切换相关模型');
     select.title=entry.title;
     for(const item of c.items)select.add(new Option(item.title,item.id,false,item===entry));
     select.onchange=()=>{
       const item=c.items[select.selectedIndex];
       go(c,item,author?origin:c.links.find(l=>l.model===item.id&&l.btn)?.btn||origin,author);
     };
   }
   if(author&&!entry.animation)button(body,'保存这处关联',()=>saveLink(c,author,entry),'labSave');
   stage=add(body,'div','labStage');show(c,entry,stage,serial,author);
   if((entry.scene||entry.native)&&adapters.doubt){
     const remember=button(body,'这一步没懂',async()=>{
       if(remember.disabled)return;
       remember.disabled=true;
       try{
         const snap=capture(c,entry);
         await adapters.doubt(c,snap);
         remember.textContent='已存入待解疑问';
       }catch{remember.textContent='未保存，点此重试'}
       finally{remember.disabled=false}
     },'labSave labDoubt');
   }
   if(!full && source?.anchorNode && (rect(source.anchorNode).bottom>rect(root).bottom-10 || rect(source.anchorNode).bottom<rect(root).top)){
     root.scrollTop+=rect(source.anchorNode).top-rect(root).top-20;
   }
 }
 function mark(b){
   origin?.setAttribute('aria-expanded','false');origin?.anchorNode?.classList.remove('labSource');
   CSS.highlights?.delete('labTerm');
   if(b?.anchorNode && active?.id==='area' && window.Highlight&&CSS.highlights){
     const walker=document.createTreeWalker(b.anchorNode.closest('section')||root,NodeFilter.SHOW_TEXT);
     let t;
     while(t=walker.nextNode()){
       const match=t.data.match(/½\s*a\s*t²|at²\s*\/\s*2|t×at÷2/);
       if(match && !t.parentElement.closest('button,.model')){
         const r=document.createRange();r.setStart(t,match.index);r.setEnd(t,match.index+match[0].length);
         CSS.highlights.set('labTerm',new Highlight(r));if(match[0]!=='t×at÷2')break;
       }
     }
   }
   origin=b;b?.setAttribute('aria-expanded','true');b?.anchorNode?.classList.add('labSource');
 }
 async function show(c,item,node,n,author){
   const key=c.edition+'/'+c.id+'/'+item.id;
   if(!states.has(key))states.set(key,{});
   const state=states.get(key);
   const fail=err=>{
     if(n!==serial)return;
     node.replaceChildren();add(node,'p','labRule',err?.message||String(err||'暂时无法读取模型。'));
     add(node,'p','',origin?.anchorNode?.innerText||'返回原文查看条件，检查资源是否已下载。');
     button(node,'重试',()=>{active=null;go(c,item,origin,author)});
   };
   try{
     if(item.animation){
       dispose=LessonSketch.play(node,item.animation);
       button(node,'移除这段动画',async e=>{
         const b=e.currentTarget;
         if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确认移除';return}
         b.disabled=true;
         try{await storeScene(c,item.row,null,n);if(n===serial)close()}catch(err){fail(err)}
       },'labRule');
       return;
     }
     if(item.scene){dispose=LabScenes.mount(node,item.scene,state);return}
     if(item.native){
       node.innerHTML=model('readingLab',item.native);state.models??={};
       fillModel(node.firstChild,state,()=>{});return;
     }
     add(node,'p','labRule','正在打开…');
     lastFail=fail;
     if(!item.data)dispose=()=>adapters.stop?.(n);
     const data=item.data||await adapters.load(c,item,n);
     if(n!==serial)return;
     node.replaceChildren();
     if(data.format==='html'||data.format==='phet'){
       // The native view lives outside this web view. Place it at the final
       // coordinates without cutting short the entrance or sending per-frame IPC.
       resizeMotion?.cancel();
       node.classList.add('labExternal');
       dock.querySelector('.labReload').hidden=data.format!=='html';
       const position=()=>{
         if(n!==serial)return;
         const bounds=rect(node);
         if(entryMotion){
           const panel=rect(dock);
           bounds.x-=panel.right-document.documentElement.clientWidth;
           bounds.y-=panel.bottom-document.documentElement.clientHeight;
         }
         adapters.position(bounds,n);
       };
       const ro=new ResizeObserver(position);ro.observe(node);
       dispose=()=>{ro.disconnect();adapters.stop(n)};position();
       return;
     }
     dispose=Demonstration.attach(node,data,fail,state);
   }catch(e){fail(e)}
 }
 async function change(c,id,newLink){
   const edits=options.filter(a=>a.id!==id);
   if(newLink)edits.push(newLink);
   else edits.push({id,removed:true,section:c.id,edition:c.edition});
   try{
     await adapters.save(edits);options=edits;drawLinks(c);go(c,null,c.trigger);
   }catch{add(body,'p','labRule','关联没有保存，请检查存储空间。')}
 }
 function saveLink(c,author,entry,old){
   if(!entry){add(body,'p','labRule','模型已移除，请重新选择。');return}
   const id=old||crypto.randomUUID();
   change(c,id,{...author,id,section:c.id,edition:c.edition,model:entry.id,label:entry.title});
 }
 function editTip(c,item){
   const {row,btn,...a}=item;
   ReadingTips.edit(a,async data=>{
     const edits=options.filter(v=>v.id!==a.id);
     edits.push(data);await adapters.save(edits);options=edits;drawLinks(c);
   });
 }
 function author(range,tip=false){
   const el=range.startContainer.parentElement.closest('[data-block]');
   for(const c of catalog.values()){
     const row=c.rows.find(r=>r.el===el);if(!row||!el.contains(range.endContainer))continue;
     const quote=range.toString().trim(),pos=row.raw.indexOf(quote);
     if(!quote||pos<0||quote.length>500||identify(c.rows,{quote})!==row)return false;
     if(tip){
       if(quote.length>120)return false;
       const old=c.tips.find(a=>a.quote===quote&&a.row===row);
       editTip(c,old||{id:crypto.randomUUID(),section:c.id,edition:c.edition,block:row.block,quote,
         kind:'key',before:row.raw.slice(Math.max(0,pos-22),pos),after:row.raw.slice(pos+quote.length,pos+22)});
       return true;
     }
     go(c,null,c.trigger,{block:row.block,quote,before:row.raw.slice(Math.max(0,pos-22),pos),after:row.raw.slice(pos+quote.length,pos+quote.length+22)});
     return true;
   }
   return false;
 }
 // Old mobile courses can have a section model without a passage link.
 // Pick a unique introducing sentence, never an arbitrary repeated mention.
 const nativeHints={
   motion:['折返时的路程与位移',/位移.{0,15}(?:变化|初位置).{0,70}路程|路程.{0,26}位移/,/位移.{0,12}(?:变化|初位置)|折返/],
   oxygen:['氧气与臭氧的粒子',/氧气.{0,35}臭氧|臭氧.{0,35}氧气/,/同素异形体|臭氧/],
   trace:['跟着循环算一遍',/循环.{0,16}(?:变量|体|执行)|for .{0,20}range/,/循环/],
   refs:['复制公式时单元格怎样变',/(?:相对|绝对|混合)引用/,/复制公式|单元格引用/],
   levels:['从记录到应用',/数据.{0,20}信息.{0,20}知识/,/数据.{0,20}信息|信息.{0,20}知识/]
 };
 function mobilePosition(c,item){
   const hint=nativeHints[item.native];
   const rows=c.rows.filter(r=>r.el.tagName!=='H3');
   const conditions=hint?hint.slice(1).map(re=>r=>re.test(r.raw)):[];
   if(item.title?.trim().length>=2)conditions.push(r=>r.raw.includes(item.title.trim()));
   for(const matches of conditions){
     const hits=rows.filter(matches);
     if(hits.length===1)return hits[0];
   }
   if(c.sheet && conditions.some(test=>test(c.sheet)))return c.sheet;
 }
 function drawLinks(c,initial=false){
   for(const l of c.links||[])l.btn?.remove();
   const base=c.auto.map(l=>({...l,model:l.id,label:names[l.id]||c.items.find(i=>i.id===l.id)?.title,auto:true}));
   for(const item of c.items)if(item.animation)base.push({model:item.id,label:item.title,row:item.row,auto:true});
   const custom=options.filter(a=>!a.removed&&a.section===c.id&&a.edition===c.edition)
     .map(a=>({...a,row:identify(c.inline&&a.block?c.rows.filter(r=>r.block===a.block):c.rows,a)}));
   c.tips=custom.filter(a=>a.note);
   c.links=[...custom.filter(a=>!a.note),...base.filter(l=>!custom.some(a=>a.row===l.row&&a.model===l.model))];
   if(c.inline){
     for(const item of c.items){
       if(c.links.some(l=>l.model===item.id&&l.row))continue;
       if(item.scene==='signed'&&c.links.some(l=>l.model==='area'))continue;
       const hasAnchor=custom.some(l=>!l.note&&l.model===item.id);
       const row=!hasAnchor&&mobilePosition(c,item);
       c.links.push({row:row||c.end,model:item.id,label:item.title,auto:true});
     }
   }
   const inserted=new Map();
   for(const link of c.links){
     const item=c.items.find(i=>i.id===link.model);
     if(!item||!link.row||c.items.filter(i=>i.id===item.id).length!==1)continue;
     const label=link.label||item.title,anchor=link.row.el;
     const prev=inserted.get(anchor);
     if(prev?.models.has(item.id))continue;
     const b=button(anchor.parentElement,'▷  '+(c.inline?'':'看模型 · ')+label,()=>go(c,item,b),'labLink');
     b.anchorNode=anchor;b.title=label;b.setAttribute('aria-expanded','false');
     b.dataset.scene=item.scene||item.native||'external';link.btn=b;(prev?.last||anchor).after(b);
     inserted.set(anchor,{last:b,models:(prev?.models||new Set()).add(item.id)});

   }
   if(!initial)ReadingTips.mount(root,catalog.values());
 }
 async function savedScenes(api){
   const rows=JSON.parse(await api.load());
   if(!Array.isArray(rows))throw Error('无法读取已保存的动画。');
   return rows;
 }
 async function storeScene(c,row,animation,n){
   const api=adapters.sketch;
   const list=await savedScenes(api);
   if(n!==serial||catalog.get(c.id)!==c)return;
   const next=list.filter(v=>v.section!==c.id||v.block!==row.block);
   if(animation)next.push({section:c.id,block:row.block,raw:row.raw,animation});
   await api.save(JSON.stringify(next));
   if(catalog.get(c.id)===c)await refresh();
 }
 function compose(id,author){
   const c=catalog.get(id);
   if(!c||!adapters.sketch||!c.rows.length)return;
   go(c,null,c.trigger||c.rows[0].el);
   body.replaceChildren();
   const n=serial;
   dock.querySelector('.labTitle').textContent='制作互动动画';
   add(body,'p','labRule','选择动画要放在哪一段');
   const select=add(body,'select','labSelect');select.setAttribute('aria-label','选择讲义段落');
   c.rows.forEach((r,i)=>select.add(new Option((i+1)+'　'+r.raw.slice(0,34),i,false,r.block===author?.block)));
   const preview=add(body,'p','sketchPreview');
   const input=add(body,'input','sketchFocus');input.placeholder='想看哪一步变化？（选填）';input.maxLength=160;
   input.setAttribute('aria-label','演示重点');
   const info=add(body,'p','labRule');
   const status=add(body,'p','labRule');status.setAttribute('role','status');
   function update(){
     const row=c.rows[select.selectedIndex];
     preview.textContent=Array.from(row.raw).slice(0,1400).join('');
     input.value=row.block===author?.block?author.quote.slice(0,160):'';
     info.textContent='把上方文字和演示重点发给当前文字模型，按用量计费。动画保存在这台设备。'+(c.items.some(i=>i.animation&&i.row===row)?'保存后会替换本段旧动画。':'');
   }
   select.onchange=update;update();select.focus({preventScroll:true});
   const save=button(body,'生成动画',async()=>{
     const row=c.rows[select.selectedIndex];
     select.disabled=input.disabled=save.disabled=true;status.textContent='正在制作动画…';
     try{
       const result=await adapters.sketch.generate(preview.textContent,input.value.trim());
       if(n!==serial)return;
       const animation=LessonSketch.parse(result);
       await storeScene(c,row,animation,n);
       if(n!==serial)return;
       const item=c.items.find(i=>i.animation&&i.row===row);
       if(!item)throw Error('请重新打开这节讲义查看动画。');
       go(c,item,c.links.find(l=>l.model===item.id)?.btn);
     }catch(err){
       status.textContent=err instanceof SyntaxError?'模型返回的动画格式不完整。':String(err.message||err);
       save.disabled=select.disabled=input.disabled=false;
     }
   },'labSave');
 }
 async function refresh(){
   const original=catalog;
   try{
     const api=adapters.sketch;
     const result=await adapters.list();
     const scenes=api?await savedScenes(api).catch(()=>[]):[];
     if(original!==catalog)return;
     const edits=result.edits||[],ids=new Set(edits.map(a=>a.id));
     options=[...(result.links||[]).filter(a=>!ids.has(a.id)),...edits];
     const s=spot();
     for(const c of catalog.values()){
       c.items=c.fixed.concat((result.items||[]).filter(i=>i.section===c.id));
       for(const s of scenes){
         if(s?.section!==c.id)continue;
         const row=c.rows.find(r=>r.block===s.block&&r.raw===s.raw);
         if(!row)continue;
         try{
           const animation=LessonSketch.parse(s.animation);
           c.items.push({id:'animation-'+row.block,title:animation.title,row,animation});
         }catch{}
       }
       for(const it of c.items)if(!it.animation&&it.title?.length>2){
         const row=identify(c.rows,{quote:it.title});
         if(row&&row.raw.includes('随文观察')&&!options.some(l=>l.section===c.id&&l.model===it.id)&&!c.auto.some(a=>a.id===it.id))c.auto.push({id:it.id,row});
       }
       drawLinks(c,true);
     }
     ReadingTips.mount(root,catalog.values());
     restoreSpot(s);
   }catch(e){for(const c of original.values())c.error=String(e)}
 }
 function hidden(){if(document.hidden)close(false)}
 function checkOverlay(){if(dock&&document.querySelector('dialog[open]'))close(false)}
 function mount(scroll,sections,api){

   clear();root=scroll;adapters=api;options=[];
   document.addEventListener('visibilitychange',hidden);
   overlay=new MutationObserver(checkOverlay);overlay.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
   ratio=api.preferences?.ratio||.44;height=api.preferences?.height||.62;
   for(const c of sections){
     catalog.set(c.id,c);
     c.auto=inferred(c.subject,c.rows);
     const ids=new Set(c.auto.map(a=>a.id));
     if(ids.has('area'))ids.add('signed');
     c.fixed=[...ids].map(id=>({id,title:names[id],scene:id}));
     if(c.native&&Object.hasOwn(nativeHints,c.native))c.fixed.push({id:'builtin-'+c.native,native:c.native,title:nativeHints[c.native][0]});
     if(c.demo)c.fixed.push({id:'embedded',title:c.demo.caption,data:c.demo});
     c.items=c.fixed;
     drawLinks(c,true);
     if(c.trigger)c.trigger.onclick=e=>{e.stopPropagation();go(c,null,c.trigger)};
   }
   savedSpot=spot();root.addEventListener('scroll',updateSpot,{passive:true});
   window.addEventListener('resize',resize);
   observer=new ResizeObserver(()=>{if(dock)layout(savedSpot)});observer.observe(document.body);
   document.addEventListener('keydown',shortcut,true);
   return refresh();
 }
 function clear(){
   ReadingTips.stop();
   document.removeEventListener('visibilitychange',hidden);overlay?.disconnect();
   close(false);observer?.disconnect();root?.removeEventListener('scroll',updateSpot);
   window.removeEventListener('resize',resize);document.removeEventListener('keydown',shortcut,true);
   cancelAnimationFrame(frame);root=null;current=origin=savedSpot=null;catalog=new Map();states.clear();
 }
 return {compose,failed:n=>{if(n===serial)lastFail?.(Error('模型未能加载，请检查网络或资源文件。'))},layout,mount,close,clear,author,spot,restoreSpot,identify,inferred,open:id=>{const c=catalog.get(id);if(c)go(c,null,c.trigger)}};
})();
