// Print uses static, self-contained representations. Only built-in code interprets model data.
function paperFigure(title){
  const node=document.createElement('figure');node.className='paperDiagram';
  part('figcaption',node).textContent=title;return node;
}
function paperGrid(host,rows){
  const table=part('table',host);
  rows.forEach((row,i)=>{
    const tr=part('tr',table);
    for(const value of row)part(i?'td':'th',tr).textContent=value;
  });
}
function routeDiagram(){
  const fig=paperFigure('往返过程中，路程和位移怎样变？');
  const svg=part('div',fig);
  svg.innerHTML='<svg role="img" aria-label="从起点向东走六米，再原路返回六米" viewBox="0 0 460 139" xmlns="http://www.w3.org/2000/svg">'+
    '<g font-family="sans-serif" font-size="11" fill="#1c2836">'+
    '<text x="4" y="38">①  向东走 6 m</text><text x="4" y="100">②  向西返回 6 m</text>'+
    '<g stroke="#8a939c" stroke-dasharray="2 3"><path d="M120 22V118 M298 22V118"/></g>'+
    '<g text-anchor="middle"><text x="120" y="13">起点</text><text x="298" y="13">折返点</text>'+
    '<text x="120" y="134">0 m</text><text x="298" y="134">6 m</text></g>'+
    '<path d="M120 35H296M120 85H296" stroke="#192b40" stroke-width="2"/>'+
    '<path d="M288 30l10 5-10 5M288 80l10 5-10 5" fill="#192b40"/>'+
    '<path d="M298 85V103H122" stroke="#192b40" stroke-width="2" stroke-dasharray="5 3" fill="none"/>'+
    '<path d="M130 98l-10 5 10 5" fill="#192b40"/>'+
    '<circle cx="298" cy="35" r="3.6"/><circle cx="120" cy="103" r="3.6"/>'+
    '<text x="332" y="31">路程　6 m</text><text x="332" y="47">位移　+6 m</text>'+
    '<text x="332" y="90">路程　6 + 6 = 12 m</text><text x="332" y="106">位移　6 − 6 = 0 m</text></g></svg>';
  part('small',fig).textContent='向东为正方向。实线是去程，虚线是回程，圆点表示这一阶段的终点。';
  return fig;
}
function oxygenDiagram(){
  const fig=paperFigure('氧气和臭氧的分子组成');
  const pairs=[[65,50],[91,50],[272,55],[295,42],[318,55]];
  part('div',fig).innerHTML='<svg viewBox="0 0 460 90" role="img" aria-label="氧气分子含两个氧原子，臭氧分子含三个氧原子">'+
    '<g text-anchor="middle" font-family="sans-serif" font-size="12" fill="#192b40">'+
    '<text x="78" y="16">氧气分子  O₂</text><text x="295" y="16">臭氧分子  O₃</text>'+
    pairs.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="13" stroke="#192b40" fill="#fafafa"/><text x="'+x+'" y="'+(y+4)+'">O</text>').join('')+
    '<text x="78" y="85">2 个氧原子</text><text x="295" y="85">3 个氧原子</text></g></svg>';
  part('small',fig).textContent='圆圈只表示原子个数，不表示真实大小或键角。';
  return fig;
}
function lessonDiagram(type,node){
  if(type==='motion')return routeDiagram();
  if(type==='oxygen')return oxygenDiagram();
  if(type==='trace'){
    const fig=paperFigure('循环跟踪　·　s 如何累加');
    part('pre',fig).textContent=pythonTrace.lines.join('\n');
    const rows=[['i','是否为奇数','本轮结束时的 s']];
    const last=new Map();
    for(const state of pythonTrace.frames)if(state.i!=null)last.set(state.i,state.s);
    for(const [i,s] of last)rows.push([i,i%2?'是':'否',s]);
    paperGrid(fig,rows);return fig;
  }
  if(type==='levels'){
    const fig=paperFigure('从数字到决策');
    for(const btn of node.querySelectorAll('[data-stage]')){
      btn.click();
      const row=part('p',fig);
      part('b',row).textContent=btn.textContent+'　';
      row.append(node.querySelector('.step b').textContent+'。'+node.querySelector('.step p').textContent);
    }
    return fig;
  }
  if(type==='refs'){
    const fig=paperFigure('向下复制一行　·　相对引用与锁定行号');
    const rows=[['单元格','公式','代入数值']];
    for(const lockRow of [false,true]){
      const {source,target}=Core.refs({from:'D2',to:'D3',lockRow});
      for(const cell of [source,target])rows.push([cell.address,cell.formula,cell.factors.join(' × ')+' = '+cell.value]);
    }
    paperGrid(fig,rows);
    part('small',fig).textContent='比较两组公式。行号前的 $ 固定该行，另一项仍随目标行改变。';
    return fig;
  }
}
function modelPair(d){
  try{
    const bytes=Uint8Array.from(atob(d.data),c=>c.charCodeAt(0));
    const mesh=Demonstration.geometry(d.format,bytes);
    const fig=paperFigure(d.caption);
    const pair=part('div',fig);pair.className='twoViews';
    for(const [angle,caption] of [[0,'原始视角'],[Math.PI/3,'绕纵轴旋转 60°']]){
      const frame=part('div',pair);
      const container=document.createElement('div');
      Demonstration.paint(container,mesh,{angle,ink:true});
      const img=part('img',frame);img.src=container.firstChild.toDataURL();img.width=1300;img.height=860;img.alt=d.caption;
      part('small',frame).textContent=caption;
    }
    return fig;
  }catch{return null}
}
function printedTopic(t){
  const adapt=lines=>(lines||[]).map(s=>s
    .replace(/拖动滑块，看看这两个量怎样变化。/g,'')
    .replace(/(?:点击|点按|轻触|拖动|滑动|按下|打开Lumo|在 Lumo 打开)[^。！？\n]{0,32}(?:滑块|按钮|播放|复位|演示|模型|本节|屏幕)[^。！？\n]{0,32}[。！？]?/g,'')
    .replace(/蓝线是经过的路线[　 ]*虚线是位移/g,'')
    .trim()).filter(Boolean);
  return {...t,body:adapt(t.body),after:adapt(t.after),demo:null};
}
