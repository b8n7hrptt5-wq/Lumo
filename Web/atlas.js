'use strict';
// Relationships are traceable to the two sections, never inferred from spatial proximity.
globalThis.LumoAtlas=(()=>{
 // Shared vocabulary is evidence of wording, never proof of equivalent meanings.
 const generic=/^(?:观察结构|判断方向|分析原因|说明理由|分析问题|思考过程|完整性|讲解|步骤|相同点|不同点|易混点|基本概念|判断依据|先看条件|解决问题|举例说明|解题思路|解题步骤|注意事项|常见错误|方法总结|学习目标|归纳总结|得出结论|考点分析|阅读材料|教学目标|记忆方法|答案解析|练习题|看图|辨析|对照|举例|分析|理解|补充|原题|推导|练习|拓展|规律|前提|特点|作用|影响|联系|结果|目的|要求|依据|比较|现象|原理|说明|思路|过程|结构|方向|变化|应用|意义|判断方法|做题方法|读题|问题分析|易错提醒|易错点|小提示)$/;
 const palette=['#4d88db','#a36ad4','#0f9f8a','#d85c91','#d28a32','#4caa58','#6562c3','#c7574c'];
 function network(topics,links=[]){
   const ids=new Map(topics.map((t,i)=>[t.id,i])),edges=[],adj=topics.map(()=>new Map()),terms=new Map(),units=new Map();
   function add(a,b,reason,manual=false){
     if(a===b||!adj[a]||!adj[b]||adj[a].has(b))return;
     const edge={a,b,reason,manual,cross:topics[a].subject!==topics[b].subject};
     adj[a].set(b,edge);adj[b].set(a,edge);edges.push(edge);
   }
   for(const l of links)add(ids.get(l.a??l[0]),ids.get(l.b??l[1]),'手动关联',true);
   topics.forEach((t,i)=>{
     const key=JSON.stringify([t.subject,t.unitId??t.unit]);
     const unit=units.get(key)||[];unit.push(i);units.set(key,unit);
     const words=new Set([t.title,...String(t.text).matchAll(/\*\*([^*\n]{2,14})\*\*/g)].map(x=>typeof x==='string'?x:x[1]));
     for(const word of words){
       if(!word||word.length<2||word.length>36||/[？。，！：]/.test(word)||/^(?:例题|注意|答案|解析|重点|总结|易错|问题|提示|练习|考点|结论|小结|思考|方法|条件|原因|判断|定义|概念|例如|公式|计算|步骤|单位|区别)\d*$/.test(word))continue;
       const owners=terms.get(word)||[];owners.push(i);terms.set(word,owners);
     }
   });
   // Index exact vocabulary by first two characters. One pass per body instead of scanning every pair.
   const prefixes=new Map();
   for(const [word,owners] of terms){
     if(owners.length>12)continue;
     const key=word.slice(0,2),group=prefixes.get(key)||[];
     group.push({word,owners});prefixes.set(key,group);
   }
   topics.forEach((t,i)=>{
     const text=t.text||'',seen=new Set();
     for(let p=0;p<text.length-1;p++){
       const group=prefixes.get(text.slice(p,p+2));if(!group)continue;
       for(const {word,owners} of group){
         if(seen.has(word)||!text.startsWith(word,p))continue;
         if(/[a-z0-9]$/i.test(word)&&/[a-z0-9]/i.test(text[p+word.length]||''))continue;
         if(/^[a-z0-9]/i.test(word)&&/[a-z0-9]/i.test(text[p-1]||''))continue;
         seen.add(word);
         for(const j of owners){
           const cross=topics[j].subject!==t.subject;
           if(cross&&(generic.test(word)||(word.length<3&&!text.includes('**'+word+'**'))))continue;
           add(i,j,cross?'跨学科 · 共同用词「'+word+'」（含义可能不同）':t.subject+'《'+t.title+'》原文提到「'+word+'」');
         }
       }
     }
   });
   for(const unit of units.values())for(let j=1;j<unit.length;j++)add(unit[j-1],unit[j],'同一单元相邻小节');
   return {topics,edges,adj};
 }
 // Stable seeds, chapter grouping, local collision grid and short springs. Never simulate while panning.
 function layout(net,subset,aspect){
   const groups=new Map(),points=new Map();
   for(const i of subset){
     const t=net.topics[i],group=groups.get(t.subject)||[];
     group.push(i);groups.set(t.subject,group);
   }
   if(subset.length<=8){
     subset.forEach((i,k)=>{
       const a=2*Math.PI*k/subset.length-Math.PI/2;
       points.set(i,{i,x:Math.cos(a)*Math.min(100,88*aspect),y:Math.sin(a)*91});
     });
     return {points,edges:net.edges.filter(l=>points.has(l.a)&&points.has(l.b))};
   }
   const radius=Math.sqrt(subset.length)*12,phi=2.39996323;
   let j=0;
   for(const ids of [...groups.values()].sort((a,b)=>b.length-a.length)){
     const a=(j-1)*2*Math.PI/Math.max(1,groups.size-1)-.56;
     const dist=j===0?0:radius*(groups.size===2?1.45:.86);
     const cx=Math.cos(a)*dist*Math.sqrt(aspect),cy=Math.sin(a)*dist;
     const chapter=new Map();
     for(const i of ids){
       const t=net.topics[i],key=t.unitId??t.unit;
       if(!chapter.has(key))chapter.set(key,chapter.size);
     }
     ids.forEach((i,k)=>{
       const t=net.topics[i],n=chapter.get(t.unitId??t.unit);
       const ring=Math.sqrt((n+.5)*ids.length/chapter.size)*18,spread=Math.sqrt(ids.length/chapter.size)*10;
       const x=cx+(Math.cos(n*phi)*ring+Math.cos(k*phi)*spread)*Math.sqrt(aspect);
       const y=cy+Math.sin(n*phi)*ring+Math.sin(k*phi)*spread;
       points.set(i,{i,x,y,cx,cy});
     });j++;
   }
   const edges=net.edges.filter(l=>points.has(l.a)&&points.has(l.b));
   const grid=new Map();
   for(let pass=0;pass<(subset.length>1500?9:28);pass++){
     grid.clear();
     for(const {a,b,cross} of edges){
       const u=points.get(a),v=points.get(b),dx=v.x-u.x,dy=v.y-u.y;
       const f=Math.max(0,1-37/(Math.hypot(dx,dy)||1))*(cross?.011:.022);
       u.x+=dx*f;u.y+=dy*f;v.x-=dx*f;v.y-=dy*f;
     }
     for(const p of points.values()){
       p.x+=(p.cx-p.x)*.003;p.y+=(p.cy-p.y)*.003;
       const cell=Math.floor(p.x/25)+Math.floor(p.y/25)*65536;
       for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
         const peers=grid.get(cell+x+y*65536);if(!peers)continue;
         for(const q of peers){
           const dx=p.x-q.x,dy=p.y-q.y,r=Math.hypot(dx,dy)||1;
           if(r>23)continue;
           const f=(23-r)*.46/r;p.x+=dx*f;p.y+=dy*f;q.x-=dx*f;q.y-=dy*f;
         }
       }
       if(!grid.has(cell))grid.set(cell,[]);grid.get(cell).push(p);
     }
   }
   return {points,edges};
 }
 function mount(root,net,subset,choose,opts={}){
   root._dispose?.();root.replaceChildren();
   if(!subset.length){root.textContent='没有匹配的小节。试试清空搜索或切换学科。';return}
   const {topics,adj}=net,subjects=[...new Set(topics.map(t=>t.subject))];
   const color=i=>opts.color?.(i)||palette[subjects.indexOf(topics[i].subject)%palette.length];
   const el=(tag,cls,parent=root)=>{const v=document.createElement(tag);v.className=cls;parent.append(v);return v};
   const legend=el('div','atlasLegend');
   for(const name of new Set(subset.map(i=>topics[i].subject))){
     const tag=el('span','',legend);tag.style.setProperty('--dot',palette[subjects.indexOf(name)%palette.length]);tag.textContent=name;
   }
   if(opts.color)legend.hidden=true;
   const frame=el('div','constellation'),status=el('div','atlasStatus');
   const svg=(parent,tag,attrs={})=>{
     const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
     for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
     parent.append(n);return n;
   };
   const surface=svg(frame,'svg',{tabindex:0,role:'group','aria-label':'知识图谱。方向键平移，加减键缩放，回车打开小节。'});
   const world=svg(surface,'g'),wires=svg(world,'g'),dots=svg(world,'g'),labels=svg(surface,'g',{'pointer-events':'none'});
   const {points,edges}=layout(net,subset,Math.min(1.85,Math.max(.55,frame.clientWidth/(frame.clientHeight||400))));
   const cross=edges.filter(x=>x.cross).length;
   const summary=subset.length+' 节 · '+cross+' 条跨科联系';
   status.textContent=summary;
   // Keep a light connected skeleton during rapid viewport changes on dense libraries.
   const dense=edges.length>2000,extra=dense?svg(wires,'g'):wires;
   let settleTimer;
   function moving(){
     if(!dense)return;
     extra.style.display='none';
     clearTimeout(settleTimer);
     settleTimer=setTimeout(()=>{extra.style.display=''},145);
   }
   const lines=new Map(),circles=new Map();
   function position(i){
     const p=points.get(i);
     circles.get(i)?.setAttribute('transform','translate('+p.x+' '+p.y+')');
     for(const edge of adj[i].values()){
       const line=lines.get(edge);if(!line)continue;
       const k=edge.a===i?1:2;
       line.setAttribute('x'+k,p.x);line.setAttribute('y'+k,p.y);
     }
   }
   const covered=new Set();
   for(const edge of edges){
     const essential=edge.manual||!covered.has(edge.a)||!covered.has(edge.b);
     covered.add(edge.a);covered.add(edge.b);
     const line=svg(essential?wires:extra,'line',{class:edge.manual?'manual':edge.cross?'cross':''});
     svg(line,'title').textContent=edge.reason;lines.set(edge,line);
   }
   let z=1,fit=1,x=0,y=0,hot=null,tick=0,refit=true;
   function highlight(i){
     if(i===hot)return;
     for(const [k,on] of [[hot,false],[i,true]])if(k!=null){
       circles.get(k)?.classList.toggle('lit',on);
       for(const [n,l] of adj[k]){
         circles.get(n)?.classList.toggle('lit',on);lines.get(l)?.classList.toggle('lit',on);
       }
     }
     hot=i;world.classList.toggle('exploring',i!=null);
     status.textContent=i==null?summary:topics[i].subject+' · '+topics[i].title+' · '+adj[i].size+' 条联系';
     refresh();
   }
   for(const [i,p] of points){
     const g=svg(dots,'g',{'data-node':i,'data-dot':i,tabindex:0,role:'button','aria-label':topics[i].subject+' · '+topics[i].title});
     p.radius=Math.min(10,4+Math.sqrt(adj[i].size)*1.35);
     svg(g,'circle',{r:p.radius,fill:color(i)});
     svg(g,'title').textContent=topics[i].title;
     circles.set(i,g);position(i);
   }
   const priority=subset.slice().sort((a,b)=>adj[b].size-adj[a].size);
   function paint(){
     const w=frame.clientWidth,h=frame.clientHeight;
     tick=0;world.setAttribute('transform','translate('+x+' '+y+') scale('+z+')');
     const placed=[],fragment=document.createDocumentFragment();
     const order=hot==null?priority:[hot,...adj[hot].keys(),...priority];
     if(subset.length>45&&z/fit<1.45&&hot==null){labels.replaceChildren();return}
     // Bin visible discs by height; a caption only needs to check its own band.
     const bands=new Map(),used=new Set();
     for(const p of points.values()){
       const cx=p.x*z+x,cy=p.y*z+y,r=p.radius*z+4;
       if(cx+r<0||cx-r>w||cy+r<0||cy-r>h)continue;
       const disc={cx,cy,r};
       for(let k=Math.floor((cy-r-10)/24);k<=Math.floor((cy+r+10)/24);k++){
         if(!bands.has(k))bands.set(k,[]);
         bands.get(k).push(disc);
       }
     }
     for(const i of order){
       if(used.has(i)||!points.has(i))continue;
       used.add(i);
       if(hot!=null&&i!==hot&&!adj[hot].has(i))continue;
       const p=points.get(i),px=p.x*z+x,cy=p.y*z+y,offset=p.radius*z+16;
       const name=topics[i].title,r=6.8*name.length+5;
       if(px<r||px>w-r||cy<0||cy>h)continue;
       const clear=mid=>mid>=11&&mid<=h-11&&
          !bands.get(Math.floor(mid/24))?.some(d=>Math.abs(d.cy-mid)<d.r+10&&Math.abs(d.cx-px)<r+d.r)&&
          !placed.some(b=>Math.abs(b.y-mid)<22&&Math.abs(b.x-px)<r+b.r);
       const mid=clear(cy+offset)?cy+offset:clear(cy-offset)?cy-offset:null;
       if(mid===null)continue;
       const py=mid+4;
       placed.push({x:px,y:mid,r});
       svg(fragment,'text',{x:px,y:py,'text-anchor':'middle'}).textContent=name;
       if(placed.length>=(z/fit<1.45&&subset.length>45?Math.max(4,Math.floor(w/95)):Math.min(110,Math.ceil(w*h/5000))))break;
     }
     labels.replaceChildren(fragment);
   }
   function refresh(){if(!tick)tick=requestAnimationFrame(paint)}
   function reset(){
     const list=[...points.values()],xs=list.map(p=>p.x),ys=list.map(p=>p.y);
     const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
     const w=frame.clientWidth,h=frame.clientHeight;if(!w||!h)return;
     z=fit=Math.min(1.65,w/(r-l+68),h/(b-t+68));x=(w-(l+r)*z)/2;y=(h-(t+b)*z)/2;refit=true;paint();
   }
   function zoom(factor,a=frame.clientWidth/2,b=frame.clientHeight/2){
     moving();
     const next=Math.max(fit*.35,Math.min(Math.max(fit*12,4),z*factor));
     x=a-(a-x)*next/z;y=b-(b-y)*next/z;z=next;refit=false;refresh();
   }
   function locate(i){const p=points.get(i);if(!p)return;z=Math.max(z,1.5);x=frame.clientWidth/2-p.x*z;y=frame.clientHeight/2-p.y*z;refit=false;highlight(i);refresh()}
   const hits=new Map();let dragging=null,moved=false,pinch;
   const id=e=>e.target.closest?.('[data-node]')?.dataset.node;
   const pair=()=>{const [a,b]=hits.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}};
   surface.onpointerdown=e=>{
     if(e.button!==0)return;
     e.preventDefault();
     const r=surface.getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top};
     surface.setPointerCapture(e.pointerId);hits.set(e.pointerId,p);
     if(hits.size===1){dragging=id(e);moved=false}
     else{moved=true;dragging=null;pinch=pair()}
   };
   surface.onpointermove=e=>{
     const old=hits.get(e.pointerId);
     if(!old){if(!hits.size)highlight(id(e)==null?null:+id(e));return}
     const r=surface.getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top},dx=p.x-old.x,dy=p.y-old.y;
     if(!moved&&Math.hypot(dx,dy)<4)return;
     hits.set(e.pointerId,p);moved=true;refit=false;
     if(hits.size>=2){
       const pairNow=pair();x+=pairNow.x-pinch.x;y+=pairNow.y-pinch.y;zoom(pairNow.d/pinch.d,pairNow.x,pairNow.y);pinch=pairNow;
     }else if(dragging!=null){
       const node=points.get(+dragging);node.x+=dx/z;node.y+=dy/z;position(+dragging);
     }else{moving();x+=dx;y+=dy}
     refresh();
   };
   surface.onpointerup=e=>{
     if(!hits.delete(e.pointerId))return;
     if(!moved&&dragging!=null)choose(+dragging);
     else if(!moved){
       const r=surface.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
       let min=8,edge;
       for(const l of edges){
         const a=points.get(l.a),b=points.get(l.b),dx=(b.x-a.x)*z,dy=(b.y-a.y)*z;
         const ax=px-a.x*z-x,ay=py-a.y*z-y,k=Math.max(0,Math.min(1,(dx*ax+dy*ay)/(dx*dx+dy*dy||1)));
         const d=Math.hypot(ax-k*dx,ay-k*dy);if(d<min){min=d;edge=l}
       }
       highlight(null);if(edge)status.textContent=topics[edge.a].title+' ↔ '+topics[edge.b].title+' · '+edge.reason;
     }
     dragging=null;
   };
   surface.onpointercancel=e=>{hits.delete(e.pointerId);dragging=null;moved=true};
   surface.onpointerleave=()=>{if(!hits.size)highlight(null)};
   surface.addEventListener('wheel',e=>{
     e.preventDefault();const r=surface.getBoundingClientRect();
     if(!e.ctrlKey&&(e.deltaX||e.shiftKey)){moving();x-=e.shiftKey?e.deltaY:e.deltaX;y-=e.shiftKey?0:e.deltaY;refit=false;refresh()}
     else zoom(Math.exp(Math.max(-.42,Math.min(.42,-e.deltaY*.004))),e.clientX-r.left,e.clientY-r.top);
   },{passive:false});
   surface.onkeydown=e=>{
     const i=id(e);
     if(i!=null&&['Enter',' '].includes(e.key))choose(+i);
     else if(['+','=','-'].includes(e.key))zoom(e.key==='-'?.8:1.25);
     else if(e.key==='0')reset();
     else if(e.key.startsWith('Arrow')){x+=e.key==='ArrowRight'?-38:e.key==='ArrowLeft'?38:0;y+=e.key==='ArrowDown'?-38:e.key==='ArrowUp'?38:0;refit=false;refresh()}
     else return;
     e.preventDefault();e.stopPropagation();
   };
   surface.onfocusin=e=>{if(!hits.size&&id(e)!=null)locate(+id(e))};
   const observer=new ResizeObserver(()=>refit?reset():refresh());
   observer.observe(frame);
   const end=()=>{observer.disconnect();clearTimeout(settleTimer);cancelAnimationFrame(tick);lifecycle.disconnect()};
   const lifecycle=new MutationObserver(()=>{if(!frame.isConnected)end()});lifecycle.observe(document.body,{childList:true,subtree:true});
   root._dispose=end;
   reset();
   return {reset,zoom,locate,highlight};
 }
 return {network,layout,mount};
})();
