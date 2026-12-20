'use strict';
// Only these named scenes are executable. Imports provide data, never drawing code.
globalThis.LabScenes=(()=>{
 const names={area:'这个 ½ 从哪来',signed:'速度图下的正负面积',slope:'重力怎样分解',solution:'稀释时谁保持不变',division:'两次分裂各分开谁'};
 const principles={
  area:'直线运动的加速度恒定。速度图下的矩形是初速度产生的位移，新增的三角形只有同底同高矩形的一半。',
  signed:'速度在时间轴上方时位移为正，下方时为负。路程把两部分的面积大小相加。',
  slope:'重力始终竖直向下。沿斜面和垂直斜面的是同一个重力的两个分量，不能再把重力加一次。',
  solution:'只加溶剂，没有反应，也没有损失溶质。定容体积指溶液的最终总体积。',
  division:'以一对同源染色体为例，只观察分离顺序。图中省略交换和其他染色体。'};
 const controls={
  area:[['v','初速度 v₀','m/s',0,8,4],['a','加速度 a','m/s²',0,4,2],['t','时间 t','s',1,6,3]],
  signed:[['v','初速度 v₀','m/s',-6,6,4],['a','加速度 a','m/s²',-4,4,-2],['t','时间 t','s',1,6,4]],
  slope:[['angle','坡角 θ','°',0,90,30],['mass','质量 m','kg',1,10,5]],
  solution:[['take','取样体积','mL',10,100,50,10],['volume','定容体积','mL',100,500,250,50]],
  division:[['step','观察步骤','',1,4,1]]};
 const fmt=n=>Number(n.toFixed(2)).toString();
 const text=(x,y,s,c='currentColor')=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+c+'">'+s+'</text>';
 const line=(x,y,u,v,c="currentColor",extra="")=>'<path d="M'+x+' '+y+'L'+u+' '+v+'" fill="none" stroke="'+c+'" stroke-width="2" '+extra+'/>';
 const blue='var(--lab-blue)',orange='var(--lab-orange)';
 function graph({v,a,t},signed){
   const end=v+a*t,hi=Math.max(1,v,end),lo=Math.min(0,v,end),dy=145/(hi-lo);
   const y=n=>34+(hi-n)*dy,z=y(0),left=46,right=314;
   let art=text(48,18,'v (m/s)')+text(321,209,'t (s)')+text(31,z+5,'0')+text(right,196,t);
   const fill=(pts,c)=>'<polygon points="'+pts+'" fill="'+c+'" fill-opacity=".28"/>';
   let explanation;
   if(!signed){
     if(v)art+=fill('46,'+z+' 46,'+y(v)+' 314,'+y(v)+' 314,'+z,blue);
     if(a)art+=fill('46,'+y(v)+' 314,'+y(v)+' 314,'+y(end),orange);
     art+=line(46,y(v),314,y(v),blue,'stroke-dasharray="5 4"');
     if(v*dy>22)art+=text(179,y(v)+v*dy/2+5,'v₀t',blue);
     if(a*t*dy>43)art+=text(248,y(v)-a*t*dy*.22,'½at²',orange);
     explanation='<b class="lb">矩形　'+v*t+' m</b><b class="lo">三角形　'+a*t*t/2+' m</b><strong>位移　'+(v*t+a*t*t/2)+' m</strong>';
   }else{
     const cross=v*end<0,zero=cross?46-268*v/(a*t):314;
     art+=fill(cross?'46,'+z+' 46,'+y(v)+' '+zero+','+z:'46,'+z+' 46,'+y(v)+' 314,'+y(end)+' 314,'+z,v+(!cross?end:0)>=0?blue:orange);
     if(cross)art+=fill(zero+','+z+' 314,'+y(end)+' 314,'+z,end>0?blue:orange);
     const d=(v+end)*t/2,pos=cross?Math.max(v,end)**2/(2*Math.abs(a)):Math.max(d,0);
     explanation='<b class="lb">正面积　'+fmt(pos)+' m</b><b class="lo">负面积　'+fmt(d-pos)+' m</b><strong>位移　'+fmt(d)+' m　 路程　'+fmt(2*pos-d)+' m</strong>';
   }
   art+=line(left,25,left,184)+line(39,z,333,z)+line(46,y(v),right,y(end),blue,'style="stroke-width:3"')+text(26,Math.min(y(v)+4,182),v||'')+text(332,y(end)+4,end);
   return [art,explanation];
 }
 function slope({mass,angle,side}){
   const r=angle*Math.PI/180,c=Math.cos(r),s=Math.sin(r),x=187-139*c*s,y=38+139*s*s;
   const val=n=>Number.isInteger(+n.toFixed(8))?fmt(n):n.toFixed(2);
   const force=10*mass;
   let art='<g transform="rotate('+(-angle)+' 187 38)">'+line(35,38,235,38)+'<rect x="163" y="14" width="48" height="24" rx="4" fill="#c7defb" stroke="#486aa4"/></g>';
   art+=line(187,38,187,177,'currentColor','marker-end="url(#labArrow)"')+line(187,38,x,y,orange,side?'stroke-dasharray="4 3"':'style="stroke-width:4"')+line(x,y,187,177,blue,side?'style="stroke-width:4"':'stroke-dasharray="4 3"');
   art+=text(247,114,'G = '+force+' N')+text(75,75,'对边',orange)+text(107,182,'邻边',blue)+text(176,206,'θ = '+angle+'°');
   return [art,'<b class="lo">G sin θ　'+val(force*s)+' N</b><b class="lb">G cos θ　'+val(force*c)+' N</b><strong>重力　'+force+' N　 ·　g = 10 N/kg</strong>'];
 }
 function solution({take,volume}){
   let art=text(78,28,'1 mol/L')+text(270,28,fmt(take/volume)+' mol/L')+text(175,105,'加水 →');
   for(const [x,n,h,density] of [[78,take,take*.9,1],[270,volume,volume*.22,take/volume]]){
     art+='<rect x="'+(x-39)+'" y="'+(174-h)+'" width="78" height="'+h+'" fill="#4698ff" opacity="'+(.18+.6*density)+'"/><path d="M'+(x-40)+' 49v126h80V49" fill="none" stroke="currentColor" stroke-width="2"/>'+text(x,201,n+' mL');
   }
   return [art,'<span>取 '+take+' mL = '+take/1000+' L，溶质 '+take/1000+' mol</span><strong>定容后　'+take/1000+' ÷ '+volume/1000+' = '+Number((take/volume).toFixed(4))+' mol/L</strong>'];
 }
 function division({step}){
   const cells=step<3?1:step===3?2:4;
   let art='';
   for(let i=0;i<cells;i++){
     const x=(i+.5)*350/cells,rad=Math.min(78,160/cells);
     art+='<circle cx="'+x+'" cy="102" r="'+rad+'" fill="#94c8ff" fill-opacity=".15" stroke="#8eb0d2"/>';
     for(const j of cells===1?[0,1]:[Math.floor(i*2/cells)]){
       const a=x+(cells===1?j*49-24:0),c=j?orange:blue;
       art+=line(a-9,80,a+9,124,c,'stroke-linecap="round" style="stroke-width:7"');
       if(step===2||step===3)art+=line(a+9,80,a-9,124,c,'stroke-linecap="round" style="stroke-width:7"');
     }
   }
   const s=['复制前 · 一对同源染色体','复制一次 · 每条有两条姐妹染色单体','第一次分裂 · 同源染色体分离','第二次分裂 · 姐妹染色单体分离'][step-1];
   return [art+text(175,204,'第 '+step+' 步　 ·　'+cells+' 个细胞'),'<strong>'+s+'</strong>'];
 }
 function mount(node,id,state){
   const rows=controls[id];
   node.innerHTML='<div class="labPlot"><svg role="img" viewBox="0 0 350 219" aria-label="'+names[id]+'"></svg></div><output aria-live="polite"></output><div class="labChoice"></div>'+
     rows.map(([key,title,unit,min,max,start,inc])=>'<label>'+title+'<b></b><input type="range" aria-label="'+title+'" name="'+key+'" min="'+min+'" max="'+max+'" step="'+(inc||1)+'"></label>').join('')+
     '<p class="labRule">'+principles[id]+'</p><button class="labReset">复位</button>';
   const inputs=Array.from(node.querySelectorAll('input'));
   const choices=node.querySelector('.labChoice');
   function draw(){
     rows.forEach(([key,title,unit,min,max,start],i)=>{
       state[key]??=start;inputs[i].value=state[key];inputs[i].previousSibling.textContent=state[key]+' '+unit;
       inputs[i].setAttribute('aria-valuetext',state[key]+' '+unit);
     });
     const [art,res]=id==='slope'?slope(state):id==='solution'?solution(state):id==='division'?division(state):graph(state,id==='signed');
     node.querySelector('svg').innerHTML='<defs><marker id="labArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>'+art;
     node.querySelector('output').innerHTML=res;
     [...choices.children].forEach((b,i)=>{
       if(id==='slope')b.setAttribute('aria-pressed',String(Number(state.side||0)===i));
       else b.disabled=i?state.step===4:state.step===1;
     });
   }
   if(id==='division'||id==='slope'){
     (id==='division'?['上一步','下一步']:['对边 · sin θ','邻边 · cos θ']).forEach((title,i)=>{
       const b=document.createElement('button');b.textContent=title;choices.append(b);
       b.onclick=()=>{if(id==='division')state.step+=i?1:-1;else state.side=i;draw()};
     });
   }
   const key=({area:'t',signed:'t',slope:'angle',solution:'volume',division:'step'})[id];
   const [,label,,min,max]=rows.find(r=>r[0]===key);
   const delta=id==='slope'?5:id==='solution'?50:1;
   const play=document.createElement('button'),reset=node.querySelector('.labReset');
   play.type='button';play.className='labPlay';reset.before(play);
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   let loop;
   function stop(){clearInterval(loop);loop=null;play.textContent=(reduced?'单步 · ':'演示 · ')+label}
   function advance(){
     if(!node.isConnected||document.hidden)return stop();
     state[key]=state[key]>=max?min:Math.min(max,state[key]+delta);
     draw();if(state[key]===max)stop();
   }
   play.onclick=()=>{
     if(loop)return stop();
     if(reduced)return advance();
     loop=setInterval(advance,id==='division'?1350:id==='slope'?260:700);play.textContent='暂停';advance();
   };
   choices.addEventListener('click',stop);
   inputs.forEach(el=>el.oninput=()=>{stop();state[el.name]=+el.value;draw()});
   reset.onclick=()=>{stop();for(const k of Object.keys(state))delete state[k];draw()};
   draw();stop();return stop;
 }
 return {mount,names,principles};
})();
