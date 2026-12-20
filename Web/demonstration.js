'use strict';
// Only coordinates and faces are read. Materials, links and scripts are ignored.
const Demonstration=(()=>{
 const meshTypes=['obj','stl','xyz','pdb','sdf','cif','mmcif','glb'];
 function geometry(format,bytes){
   const vertices=[],faces=[],symbols=[];
   const atoms=['xyz','pdb','sdf','cif','mmcif'].includes(format);
   let info={};
   const bad=()=>{throw Error('模型缺少有效坐标、面或点数过多，请简化后再试。')};
   function vertex(coords,symbol){
     if(vertices.length>= (atoms?12000:180000)||coords.length!==3||!coords.every(n=>Number.isFinite(n)&&Math.abs(n)<1e12))bad();
     vertices.push(coords);if(atoms)symbols.push(symbol);
   }
   function face(a,b,c){
     if(faces.length>=60000||![a,b,c].every(i=>Number.isInteger(i)&&vertices[i]))bad();
     faces.push([a,b,c]);
   }
   const buffer=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
   if(['cif','mmcif','sdf','glb'].includes(format)){
     const parser=typeof Structures==='undefined'?require('./structures.js'):Structures;
     if(format==='glb')parser.glb(bytes,vertex,face);
     else info=parser.molecule(format,bytes,vertex);
   }else if(format==='stl'&&bytes.length>=84&&84+50*buffer.getUint32(80,true)===bytes.length){
     for(let i=84;i<bytes.length;i+=50){
       const n=vertices.length;
       for(let j=i+12;j<i+48;j+=12)vertex([0,4,8].map(k=>buffer.getFloat32(j+k,true)));
       face(n,n+1,n+2);
     }
   }else{
     if(bytes.length>12*1024*1024)bad();
     const lines=new TextDecoder().decode(bytes).split(/\r?\n/);
     if(lines.length>500000)bad();
     const count=Number(lines[0]);
     if(format==='xyz'&&(!Number.isInteger(count)||count<1||count>12000))bad();
     for(const [i,line] of lines.entries()){
       if(line.length>32768)bad();
       const row=line.split('#')[0].trim().split(/\s+/);
       if(format==='obj'){
         if(row[0]==='v')vertex(row.slice(1,4).map(Number));
         if(row[0]==='f'){
           const ids=row.slice(1).map(t=>Number(t.split('/')[0])).map(k=>k<0?vertices.length+k:k-1);
           for(let j=2;j<ids.length;j++)face(ids[0],ids[j-1],ids[j]);
         }
       }else if(format==='stl'&&row[0]==='vertex'){
         vertex(row.slice(1,4).map(Number));const n=vertices.length;if(n%3===0)face(n-3,n-2,n-1);
       }else if(format==='xyz'&&i>=2&&vertices.length<count){
         vertex(row.slice(1,4).map(Number),row[0].slice(0,3).toUpperCase());
       }else if(format==='pdb'){
         if(row[0]==='ENDMDL')break;
         if(/^(ATOM  |HETATM)/.test(line)){
           const parts=[30,38,46].map(k=>line.slice(k,k+8).trim());if(parts.some(v=>!v))bad();
           vertex(parts.map(Number),line.slice(76,78).trim().toUpperCase()||line.slice(12,16).replace(/[^A-Za-z]/g,'')[0]||'?');
         }
       }
     }
     if(format==='xyz'&&vertices.length!==count)bad();
   }
   if(!vertices.length||(!atoms&&!faces.length))bad();
   const center=[0,1,2].map(k=>vertices.reduce((s,v)=>s+v[k],0)/vertices.length);
   let radius=0;
   for(const v of vertices){for(let i=0;i<3;i++)v[i]-=center[i];radius=Math.max(radius,Math.hypot(...v))}
   if(!atoms&&!radius)bad();
   return {vertices,faces,symbols,radius:radius||1,...info};
 }
 function paint(stage,mesh,{angle=0,ink=false,state={}}={}){
   const {vertices,faces,symbols,radius}=mesh;
   stage.innerHTML='<canvas width="1300" height="860" tabindex="0" aria-label="三维模型，方向键旋转，加减键缩放"></canvas><div class="bar"><button>缩小</button><button>复位</button><button>放大</button></div><small></small>';
   const canvas=stage.firstChild,ctx=canvas.getContext('2d');
   let x=state.x??0,y=state.y??angle,z=state.z??1,frame=0;
   const atoms=symbols.length>0;
   stage.lastChild.textContent='拖动旋转 · '+(atoms?symbols.length+' 个原子，显示第一帧坐标，球径仅为示意':'共 '+faces.length+' 个三角面，仅显示几何形状');
   let names=true,chosen=-1,current=[];
   if(atoms){
     const toggle=document.createElement('button');toggle.textContent='隐藏标签';
     stage.querySelector('.bar').append(toggle);
     toggle.onclick=()=>{names=!names;toggle.textContent=names?'隐藏标签':'显示标签';render()};
     canvas.onclick=e=>{
       const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height;
       let best=Infinity;
       for(let i=0;i<current.length;i++){
         const [a,b]=current[i],dist=Math.hypot(a-x,b-y);
         if(dist<best){chosen=i;best=dist}
       }
       names=true;toggle.textContent='隐藏标签';render();
     };
     stage.lastChild.textContent+=' · 点击原子查看标签';
   }
   function render(){
     frame=0;
     const cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),s=345*z/radius;
     const points=vertices.map(([a,b,c])=>{
       const d=c*cy-a*sy;
       return [650+s*(a*cy+c*sy),430-s*(b*cx-d*sx),s*(b*sx+d*cx)];
     });
     ctx.clearRect(0,0,1300,860);
     if(atoms){
       current=points;
       for(const [i,j,order] of mesh.edges||[]){
         const [a,b]=points[i],[c,d]=points[j];
         ctx.strokeStyle='#687f9e';ctx.lineWidth=4;
         const angle=Math.atan2(d-b,c-a);
         const n=order===2||order===3?order:1;
         for(let k=0;k<n;k++){
           const shift=7*(k-(n-1)/2),dx=shift*Math.sin(angle),dy=-shift*Math.cos(angle);
           ctx.beginPath();ctx.moveTo(a+dx,b+dy);ctx.lineTo(c+dx,d+dy);ctx.stroke();
         }
       }
       ctx.lineWidth=1;
       const colors={H:'#fdfdfd',C:'#526277',N:'#4b8bfb',O:'#eb6661',S:'#e7b947',P:'#ef954e',CL:'#60c380'};
       const order=points.map((p,i)=>i).sort((a,b)=>points[a][2]-points[b][2]);
       for(const i of order){
         const [a,b]=points[i],r=Math.max(3,Math.min(96,s*(symbols[i]==='H'?0.24:0.39)));
         const base=ink?(symbols[i]==='H'?'white':'#d9dfe4'):(colors[symbols[i]]||'#9e8dde');
         ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.fillStyle=base;ctx.fill();ctx.strokeStyle=ink?'#232d38':'#39476155';ctx.lineWidth=ink?3:1;ctx.stroke();
         if(names&&r>=17){ctx.fillStyle=ink||['H','S'].includes(symbols[i])?'#1b2634':'white';ctx.font='bold '+Math.min(r,38)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(symbols[i],a,b)}
       }
       if(names&&chosen>=0){
         const [a,b]=points[chosen];
         const label=mesh.labels?.[chosen]||symbols[chosen]+(chosen+1);
         ctx.strokeStyle='#226de9';ctx.lineWidth=4;ctx.beginPath();ctx.arc(a,b,21,0,Math.PI*2);ctx.stroke();
         ctx.fillStyle='#143958';ctx.fillRect(0,794,1300,66);ctx.font='30px system-ui';ctx.fillStyle='white';ctx.textAlign='center';ctx.fillText(label,650,837);
       }
     }else{
       const ordered=faces.map(f=>[f,points[f[0]][2]+points[f[1]][2]+points[f[2]][2]]).sort((a,b)=>a[1]-b[1]);
       for(const [f] of ordered){
         const [[a,b,c],[d,e,g],[h,i,j]]=f.map(k=>points[k]);
         const u=(e-b)*(j-c)-(g-c)*(i-b),v=(g-c)*(h-a)-(d-a)*(j-c),w=(d-a)*(i-b)-(e-b)*(h-a);
         const light=Math.abs(0.38*u+0.48*v+0.79*w)/(Math.hypot(u,v,w)||1);
         ctx.fillStyle='hsl(214,'+(ink?'0%':'65%')+','+(41+44*light)+'%)';ctx.strokeStyle=ctx.fillStyle;
         ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(d,e);ctx.lineTo(h,i);ctx.closePath();ctx.fill();ctx.stroke();
       }
     }
   }
   function adjust(dx,dy,factor=1){
     x+=dy;y+=dx;z=Math.min(8,Math.max(.2,z*factor));Object.assign(state,{x,y,z});if(!frame)frame=requestAnimationFrame(render);
   }
   let last;
   canvas.onpointerdown=e=>{last=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
   canvas.onpointermove=e=>{if(last&&canvas.hasPointerCapture(e.pointerId)){
     adjust((e.clientX-last[0])*.012,(e.clientY-last[1])*.012);last=[e.clientX,e.clientY];
   }};
   canvas.onkeydown=e=>{
     const step={ArrowLeft:[-.18,0],ArrowRight:[.18,0],ArrowUp:[0,-.18],ArrowDown:[0,.18],'+':[0,0,1.2],'-':[0,0,1/1.2]}[e.key];
     if(step){e.preventDefault();e.stopPropagation();adjust(...step)}
   };
   const [less,reset,more]=stage.querySelectorAll('button');
   less.onclick=()=>adjust(0,0,1/1.2);more.onclick=()=>adjust(0,0,1.2);reset.onclick=()=>{x=y=0;z=1;adjust(0,0)};
   render();
 }
 async function open(section){
   if(!section)return;
   const ref={subject:book.subject,unit:book.title,volume:book.volume||'',section:section.id};
   show('<div class="demoView"><small>'+safe(book.subject+' · '+book.title+' · '+section.id)+'</small><h2>'+safe(section.title)+'</h2><div id="modelList"></div><div class="bar"><button class="link" id="localModel">打开本地模型或动画…</button><button class="link" id="bindModels">关联 models.json…</button></div><p role="status" id="modelNotice"></p></div>');
   const list=$('#modelList'),notice=$('#modelNotice');
   const run=fn=>async()=>{try{await fn()}catch(e){if(notice.isConnected)notice.textContent=e.message||String(e);else failure(e)}};
   const add=(title,action)=>{
     const button=document.createElement('button');button.className='modelEntry';button.textContent=title;button.onclick=run(action);list.append(button);
   };
   async function update(){
     list.replaceChildren();
     if(section.demo)add(section.demo.caption,()=>display(section,section.demo));
     const options=await host('modelList',ref);
     options.forEach(({title,kind},index)=>add(title+' · '+kind,async()=>{
       const result=await host('modelOpen',{...ref,title,index});
       if(result&&list.isConnected)display(section,result);
     }));
     if(!list.childElementCount)list.textContent='本节还没有关联演示。可以直接打开文件，或关联整套课程的模型目录。';
   }
   $('#bindModels').onclick=run(async()=>{
     const n=await host('bindModels');if(!n)return;
     notice.textContent='已关联 '+n+' 个演示，按学科、单元和小节匹配。';await update();
   });
   $('#localModel').onclick=run(async()=>{
     const file=await host('chooseDemo',{embed:false});if(file&&list.isConnected)display(section,file);
   });
   await run(update)();
 }
 function display(section,d){
   if(!d||!book.sections.includes(section))return;
   show('<div class="demoView"><small>'+safe(section.title)+'</small><h2>'+safe(d.caption)+'</h2><div id="demoStage"></div></div>');
   const stage=$('#demoStage');
   attach(stage,d,err=>stage.textContent=err.message);
 }
 function attach(stage,d,fail,state={}){
   const type=d.format,bytes=Uint8Array.from(atob(d.data),c=>c.charCodeAt(0));
   const mesh=meshTypes.includes(type)?geometry(type,bytes):null;
   if(mesh)return paint(stage,mesh,{state});
   if(!['gif','webp','mp4','mov','m4v','webm'].includes(type))throw Error('暂不支持这种模型格式。');
   const image=['gif','webp'].includes(type);
   const player=document.createElement(image?'img':'video');
   const mime=image?'image/'+type:type==='mov'?'video/quicktime':type==='webm'?'video/webm':'video/mp4';
   if(image){player.alt=d.caption;player.src='data:'+mime+';base64,'+d.data}
   else{
     const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
     player.controls=true;player.playsInline=true;player.src=url;
     const observer=new MutationObserver(()=>{if(!player.isConnected){player.pause();URL.revokeObjectURL(url);observer.disconnect()}});
     observer.observe(document.body,{childList:true,subtree:true});
   }
   player.onerror=()=>{if(player.isConnected)fail(Error('文件损坏或当前系统不支持此编码。'))};
   stage.append(player);
 }
 return {open,geometry,paint,attach};
})();
if(typeof module!=='undefined')module.exports=Demonstration;

