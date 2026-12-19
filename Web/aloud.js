'use strict';
// Speech callbacks use UTF-16 offsets, as do JavaScript strings and DOM ranges.
// Highlighting never splits a text node or changes a saved ink anchor.
const Aloud=(()=>{
  const key='luma-reading';
  let active=null,seq=0,dragging=false,overlay=null;
  // Keep source spelling and DOM offsets on each row. Only the speech stream
  // receives these substitutions, and only in the corresponding subject.
  const physics=[
    ['a=(v−v₀)÷t','加速度等于末速度与初速度之差除以所用时间','a 等于括号 v 减 v 零，括号外除以 t'],
    ['v=v₀+at','末速度等于初速度加上加速度与时间的乘积','v 等于 v 零加 a 乘以 t'],
    ['v=gt','速度等于重力加速度乘以下落时间','v 等于 g 乘以 t'],
    ['h=gt²/2','下落高度等于重力加速度乘以时间的平方，再除以二','h 等于 g 乘以 t 的平方除以二'],
    ['G=mg','重力大小等于质量乘以重力加速度','G 等于 m 乘以 g'],
    ['F=kx','弹簧弹力大小等于劲度系数乘以形变量','F 等于 k 乘以 x'],
    ['ΣF=ma','合力等于质量乘以加速度','西格玛 F 等于 m 乘以 a'],
    ['F=ma','合力等于质量乘以加速度','F 等于 m 乘以 a'],
    ['f=1/T','频率等于周期的倒数','f 等于一除以 T'],
    ['v=2πr/T','线速度大小等于圆周长除以周期','v 等于二派 r 除以 T'],
    ['ω=2π/T','角速度等于二派除以周期','欧米伽等于二派除以 T'],
    ['v=ωr','线速度大小等于角速度乘以半径','v 等于欧米伽乘以 r'],
    ['F=GMm/r²','引力大小等于引力常量乘两物体的质量之积，再除以两者间距离的平方','F 等于 G 乘大 M 乘小 m，除以 r 的平方'],
    ['v=√(GM/r)','环绕速度等于引力常量与中心天体质量的乘积除以轨道半径后开平方','v 等于根号下 G 乘大 M 除以 r'],
    ['g=GM/R²','重力加速度等于引力常量乘天体质量，再除以天体半径的平方','g 等于 G 乘大 M 除以大 R 的平方'],
    ['W=Fxcosθ','恒力做的功等于力的大小、位移大小与二者夹角余弦值的乘积','W 等于 F 乘 x 乘余弦西塔'],
    ['P=W/t','平均功率等于功除以所用时间','P 等于 W 除以 t'],
    ['P=Fvcosθ','瞬时功率等于力的大小、速率与力和速度夹角余弦值的乘积','P 等于 F 乘 v 乘余弦西塔'],
    ['Eₖ=mv²/2','动能等于质量乘以速率的平方，再除以二','E 下标 k 等于 m 乘 v 的平方除以二'],
    ['F=k∣Qq∣/r²','库仑力大小等于静电力常量乘两电荷量乘积的绝对值，再除以间距的平方','F 等于 k 乘大 Q 小 q 乘积的绝对值，除以 r 的平方'],
    ['E=F/∣q∣','场强大小等于试探电荷所受电场力大小除以其电荷量的绝对值','E 等于 F 除以 q 的绝对值'],
    ['E=k∣Q∣/r²','点电荷产生的场强大小等于静电力常量乘场源电荷量的绝对值，再除以距离的平方','E 等于 k 乘大 Q 的绝对值，除以 r 的平方'],
    ['Eₚ=qφ','电势能等于电荷量乘以所在位置的电势','E 下标 p 等于 q 乘以斐'],
    ['Uₐᵦ=φₐ−φᵦ','A、B 两点间的电势差等于 A 点的电势减去 B 点的电势','U 下标 A B 等于斐下标 A 减斐下标 B'],
    ['W=qUₐᵦ','电场力做的功等于电荷量乘以从 A 到 B 的电势差','W 等于 q 乘 U 下标 A B'],
    ['C=Q/U','电容等于电容器所带电荷量与两极板间电压之比','C 等于 Q 除以 U'],
    ['I=Δq/Δt','电流等于通过导体横截面的电荷量除以相应时间','I 等于德尔塔 q 除以德尔塔 t'],
    ['I=U/R','电流等于电压除以电阻','I 等于 U 除以 R'],
    ['R=ρL/S','电阻等于电阻率乘以导线长度，再除以横截面积','R 等于柔乘以 L 除以 S'],
    ['ρ=RS/L','电阻率等于电阻乘以横截面积，再除以导线长度','柔等于 R 乘 S 除以 L'],
    ['S=πd²/4','圆的面积等于圆周率乘以直径的平方，再除以四','S 等于派乘 d 的平方除以四'],
    ['W=UIt','电功等于电压、电流和通电时间的乘积','W 等于 U 乘 I 乘 t'],
    ['P=UI','电功率等于电压乘以电流','P 等于 U 乘以 I'],
    ['P=I²R=U²/R','纯电阻电路中，电功率等于电流的平方乘以电阻，也等于电压的平方除以电阻','P 等于 I 的平方乘 R，也等于 U 的平方除以 R'],
    ['Q=I²Rt','焦耳热等于电流的平方乘以电阻，再乘以通电时间','Q 等于 I 的平方乘 R 乘 t'],
    ['I=E/(R+r)','闭合电路的电流等于电动势除以外电阻与内阻之和','I 等于 E 除以括号大 R 加小 r'],
    ['U=E−Ir','路端电压等于电动势减去电流与内阻的乘积','U 等于 E 减 I 乘小 r'],
    ['U=E−rI','路端电压等于电动势减去内阻与电流的乘积','U 等于 E 减小 r 乘 I'],
    ['B=F/(IL)','磁感应强度等于安培力大小除以电流与有效导线长度的乘积','B 等于 F 除以括号 I 乘 L'],
    ['Φ=BScosθ','磁通量等于磁感应强度、面积和磁场与面法线夹角余弦值的乘积','大斐等于 B 乘 S 乘余弦西塔'],
    ['c=λf','真空中的光速等于波长乘以频率','c 等于兰姆达乘以 f'],
    ['ε=hν','光子能量等于普朗克常量乘以频率','艾普西龙等于 h 乘以纽']
  ];
  const substances={
    'H₂O':'水','H₂':'氢气','O₂':'氧气','O₃':'臭氧','CO₂':'二氧化碳','CO':'一氧化碳','N₂':'氮气',
    'NO':'一氧化氮','NO₂':'二氧化氮','NH₃':'氨','SO₂':'二氧化硫','SO₃':'三氧化硫','SiO₂':'二氧化硅',
    'Cl₂':'氯气','Br₂':'溴','I₂':'碘','HCl':'氯化氢','HClO':'次氯酸','H₂SO₄':'硫酸',
    'NaCl':'氯化钠','NaOH':'氢氧化钠','Na₂CO₃':'碳酸钠','NaHCO₃':'碳酸氢钠','NaClO':'次氯酸钠',
    'Na₂O₂':'过氧化钠','Na₂O':'氧化钠','CaCO₃':'碳酸钙','CaO':'氧化钙','CaCl₂':'氯化钙',
    'Ca(OH)₂':'氢氧化钙','BaSO₄':'硫酸钡','Ba(OH)₂':'氢氧化钡','Mg(OH)₂':'氢氧化镁',
    'Al(OH)₃':'氢氧化铝','Al₂O₃':'氧化铝','Al₂(SO₄)₃':'硫酸铝','Cu(OH)₂':'氢氧化铜',
    'Fe₂O₃':'氧化铁','FeCl₃':'氯化铁','Fe(OH)₂':'氢氧化亚铁','Fe(OH)₃':'氢氧化铁','AgNO₃':'硝酸银',
    'CH₃CH₂OH':'乙醇','CH₃COOH':'乙酸','CH₃OCH₃':'二甲醚',
    'H⁺':'氢离子','OH⁻':'氢氧根离子','Na⁺':'钠离子','NH₄⁺':'铵根离子','Cl⁻':'氯离子','Br⁻':'溴离子',
    'I⁻':'碘离子','Fe²⁺':'亚铁离子','Fe³⁺':'三价铁离子','Cu²⁺':'铜离子','Mg²⁺':'镁离子','Ca²⁺':'钙离子',
    'Ba²⁺':'钡离子','Al³⁺':'铝离子','SO₄²⁻':'硫酸根离子','CO₃²⁻':'碳酸根离子','HCO₃⁻':'碳酸氢根离子',
    'MnO₄⁻':'高锰酸根离子','CH₃COO⁻':'乙酸根离子'
  };
  const math=new Map(physics.map(([key,meaning,short])=>[key,{meaning,short}]));
  const forms={
    '=':'[=＝]','−':'[−－-]','∣':'[∣|]','Σ':'[Σ∑]','÷':'[÷/]','₀':'[₀0]','²':'(?:²|\\^2)'
  };
  const alternatives=[...math.keys()].sort((a,b)=>b.length-a.length).map(f=>
    Array.from(f,c=>forms[c]||c.replace(/[()+]/g,'\\$&')).join('\\s*'));
  const equation=new RegExp(alternatives.join('|'),'gu');
  const indices='₀₁₂₃₄₅₆₇₈₉',numbers='零一二三四五六七八九';
  function formulaVoice(subject){
    const seen=new Set();
    function speak(key,full,short,prefix){
      if(key==='ΣF=ma')key='F=ma';
      if(key==='U=E−rI')key='U=E−Ir';
      const repeat=seen.has(key);seen.add(key);
      if(repeat)return short;
      // A noun printed immediately next to its formula is already read aloud.
      if(subject==='化学'&&prefix.trimEnd().endsWith(full))return short;
      const at=full.indexOf('等于');
      if(at>0&&prefix.trimEnd().endsWith(full.slice(0,at)))return full.slice(at);
      return full;
    }
    if(subject==='物理')return text=>text.replace(equation,(raw,i,whole)=>{
      const before=whole.slice(0,i),after=whole.slice(i+raw.length);
      // Do not read a familiar fragment as an independent equation inside
      // a longer formula, including chained equalities or named variables.
      const boundary=/[a-zA-Zα-ωΑ-Ω₀-₉0-9⁰¹²³⁴⁵⁶⁷⁸⁹ₐₑₓᵦₖₚ_⋅·±+−\-/^≈∣=＝×÷∑<>]/u;
      if(boundary.test(before.trimEnd().slice(-1))||boundary.test(after.trimStart()[0]||''))return raw;
      let name=raw.replace(/\s/g,'').replaceAll('＝','=').replace(/[－-]/gu,'−')
        .replaceAll('|','∣').replaceAll('∑','Σ').replaceAll('v0','v₀').replaceAll('^2','²');
      if(name==='a=(v−v₀)/t')name='a=(v−v₀)÷t';
      const entry=math.get(name);
      return entry?speak(name,entry.meaning,entry.short,before):raw;
    });
    if(subject==='化学')return text=>text.replace(/[A-Za-z][A-Za-z0-9₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ₙ₊₋]*(?:\([A-Za-z0-9₀-₉]+\)[A-Za-z0-9₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ₙ₊₋]*)*/gu,(raw,i,whole)=>{
      const name=raw.replace(/[0-9]/g,n=>indices[n]);
      if(!Object.hasOwn(substances,name))return raw;
      const before=whole.slice(0,i),after=whole.slice(i+raw.length);
      if(/[·⋅]\s*\d*\s*$/u.test(before)||/^\s*[·⋅]/u.test(after)||/^[\^₌−\-]/u.test(after)||
         /^\+(?!\s*\d*[A-Z])/.test(after))return raw;
      const short=Array.from(name,ch=>indices.includes(ch)?numbers[indices.indexOf(ch)]:
        ({'⁺':'正','⁻':'负','²':'二','³':'三','(':'左括号',')':'右括号'})[ch]||ch).join(' ');
      return speak(name,substances[name],short,before);
    });
    return text=>text;
  }
  function slices(text){
    const out=[];
    let cursor=0;
    function add(end){
      while(cursor<end){
        let next=Math.min(cursor+1200,end);
        if(next<end && /[\uDC00-\uDFFF]/.test(text[next]))next--;
        const raw=text.slice(cursor,next),words=raw.trim();
        if(words)out.push({from:cursor+raw.indexOf(words),words});
        cursor=next;
      }
    }
    for(const hit of text.matchAll(/[。！？!?；;]+[”’」』）】]*|\.(?=\s|$)/gu))add(hit.index+hit[0].length);
    add(text.length);
    return out;
  }
  function collect(section){
    const blocks=Array.from(section.querySelectorAll('.prose,.sub')).filter(el=>
      !el.closest('.explain,.explanation,[hidden]')&&el.getClientRects().length);
    const read=formulaVoice(typeof book==='undefined'?'':book?.subject);
    const rows=[],cursor=u.positions?.readAloud;
    const saved=blocks.find(el=>{
      if(el.dataset.block!==cursor?.block)return false;
      const r=el.getBoundingClientRect();
      return r.bottom>0&&r.top<innerHeight;
    });
    const top=page.getBoundingClientRect().top;
    const first=saved||blocks.find(el=>el.getBoundingClientRect().bottom>top)||blocks[0];
    for(const el of blocks.slice(blocks.indexOf(first))){
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const nodes=[];let raw='',node;
      while((node=walker.nextNode())){
        if(!node.data.length||node.parentElement.closest('button,.ink,svg,[hidden]'))continue;
        nodes.push({node,start:raw.length});raw+=node.data;
      }
      const parts=slices(raw);
      const resume=el===saved?parts.findIndex(part=>part.from===cursor.from):-1;
      for(const part of parts.slice(Math.max(0,resume)))rows.push({...part,el,nodes,spoken:read(part.words)});
    }
    return rows;
  }
  function sentenceRange(item){
    const range=document.createRange();
    const end=item.from+item.words.length;
    const from=item.nodes.find(n=>n.start+n.node.data.length>item.from);
    const to=item.nodes.find(n=>n.start+n.node.data.length>=end);
    if(!from?.node?.isConnected||!to?.node?.isConnected)return;
    range.setStart(from.node,item.from-from.start);
    range.setEnd(to.node,end-to.start);
    return range;
  }
  function clearHighlight(){
    window.CSS?.highlights?.delete(key);
    overlay?.remove();overlay=null;
  }
  function paint(follow=false){
    clearHighlight();
    if(!active||dragging)return;
    const range=sentenceRange(active.rows[active.index]);
    if(!range)return;
    if(follow&&!panel.open){
      const r=range.getBoundingClientRect(),bounds=page.getBoundingClientRect();
      if(r.top>bounds.bottom-54&&r.top<bounds.bottom+page.clientHeight/2){
        page.scrollTop+=r.top-bounds.top-page.clientHeight*.33;
      }
    }
    if(window.CSS?.highlights&&window.Highlight){
      CSS.highlights.set(key,new Highlight(range));
      return;
    }
    overlay=document.createElement('div');
    overlay.className='spokenRects';overlay.setAttribute('aria-hidden','true');
    for(const r of range.getClientRects()){
      const item=document.createElement('i');
      Object.assign(item.style,{left:r.left+'px',top:r.top+'px',height:r.height+'px',width:r.width+'px'});
      overlay.append(item);
    }
    document.body.append(overlay);
  }
  function controls(){
    let bar=$('#readingBar');
    const tutor=$('#tutor .original');
    if(!active||tutor){bar?.remove();bar=null;}
    else if(!bar){
      bar=document.createElement('div');
      bar.id='readingBar';bar.className='glass';bar.setAttribute('role','group');bar.setAttribute('aria-label','原文朗读');
      bar.innerHTML='<button class="link replay" title="K · 播放或暂停"></button><button class="end" title="停止" aria-label="停止">'+icon('stop')+'</button>';
      bar.querySelector('.replay').onclick=()=>toggle();
      bar.querySelector('.end').onclick=()=>stop();
      floating.append(bar);
    }
    const button=tutor||bar?.querySelector('.replay');
    if(button){
      const label=!active?'朗读原文':active.paused?'继续朗读':'暂停朗读';
      button.setAttribute('aria-label',label);
      button.innerHTML=icon(!active?'speaker':active.paused?'play':'pause');
      button.setAttribute('aria-keyshortcuts','K');
      button.title=label+' (K)';
    }
  }
  function focus(i,follow=false){
    const s=active;
    s.index=i;
    const row=s.rows[i];
    if(s.rec.positions){
      s.rec.positions.readAloud={block:row.el.dataset.block,from:row.from};
      save();
    }
    paint(follow);
  }
  function clear(forget=false){
    const old=active;active=null;
    if(forget&&old?.rec.positions){delete old.rec.positions.readAloud;save();}
    clearHighlight();controls();
  }
  function fail(error){
    clear();
    toast(error?.message||String(error||'朗读未能启动，请检查语音设置。'));
  }
  async function play(){
    const s=active;
    if(!s||!s.section.isConnected||st.route!=='book'||Exam.visible()||panel.open)return clear();
    if(typeof CloudVoice!=='undefined'&&!CloudVoice.ready())return fail('请在「设置 → 模型与语音」开启朗读。');
    const id='b'+Date.now().toString(36)+'-'+(++seq);
    s.tutor=$('#tutor .original');
    s.id=id;s.paused=false;s.text='';s.next=s.index;s.lastOffset=-1;
    while(s.next<s.rows.length){
      const row=s.rows[s.next];
      if(s.text.length+row.spoken.length+1>15000)break;
      if(s.text)s.text+='\n';
      row.start=s.text.length;s.text+=row.spoken;
      s.next++;
    }
    controls();focus(s.index);
    try{await host('speak',{readID:id,text:s.text});}
    catch(e){if(active?.id===id&&!active.paused)fail(e);}
  }
  function receive(value){
    const s=active;
    if(!s||s.paused||value?.id!==s.id)return;
    if(!s.section.isConnected||st.route!=='book'||Exam.visible())return detach();
    switch(value.type){
      case 'progress':{
        const offset=value.offset;
        if(!Number.isInteger(offset)||offset<0||offset<=s.lastOffset||offset>=s.text.length)return;
        s.lastOffset=offset;
        let i=s.index;
        while(i+1<s.next&&s.rows[i+1].start<=offset)i++;
        if(i!==s.index)focus(i,true);
        break;
      }
      case 'finished':
        if(s.next<s.rows.length){s.index=s.next;void play();}
        else clear(true);
        break;
      case 'error':fail(value.message);break;
      case 'stopped':clear();break;
    }
  }
  function pause(){
    if(!active||active.paused)return;
    const id=active.id;
    active.paused=true;controls();
    void host('stop').catch(e=>{if(active?.id===id&&active.paused)fail(e);});
  }
  function stop(){
    clear(true);
    return host('stop').catch(e=>toast(String(e?.message||e)));
  }
  // A rerender can remove the original DOM without a native playback event.
  // Retire that request while preserving its cursor, never a new tutor reply.
  function detach(){
    const stopAudio=active&&!active.paused&&!(typeof Guide!=='undefined'&&Guide.active());
    clear();
    if(stopAudio)void host('stop').catch(()=>{});
  }
  function start(section){
    if(typeof CloudVoice!=='undefined'&&!CloudVoice.ready())return toast('请在「设置 → 模型与语音」开启朗读。');
    if(st?.route!=='book'||panel.open||Exam.visible())return;
    const target=section||$$('.sc').find(e=>e.getBoundingClientRect().bottom>70)||$('.sc');
    const rows=target?collect(target):[];
    if(!rows.length){toast('本节没有可朗读的正文。');return;}
    active={rows,index:0,section:target,rec:u};
    return play();
  }
  function toggle(section){
    if(!active||section&&active.section!==section)return start(section);
    return active.paused?play():pause();
  }
  function state(){
    if(!active)return null;
    const {id,paused,text,index}=active;
    return {id,paused,text,index};
  }
  document.addEventListener('pointerdown',e=>{
    if(!active||!e.target.closest?.('.sc')||!Drawing.reading())return;
    dragging=true;clearHighlight();
  },true);
  function release(){
    if(!dragging)return;
    dragging=false;paint();
  }
  document.addEventListener('pointerup',release,true);
  document.addEventListener('pointercancel',release,true);
  window.addEventListener('blur',release);
  document.addEventListener('scroll',()=>{if(overlay)paint();},true);
  window.addEventListener('resize',()=>{if(overlay)paint();});
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.repeat||e.key.toLowerCase()!=='k'||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||
      e.target.closest?.('input,textarea,select,[contenteditable]')||panel.open||st?.route!=='book'||Exam.visible())return;
    e.preventDefault();
    if(typeof Guide!=='undefined'&&Guide.active()){Guide.toggle();return;}
    const entry=$('#tutor .original');
    if(entry)entry.click();else void toggle();
  });
  document.addEventListener('click',e=>{
    if(active&&e.target.closest?.('#tutor .talk,#tutor .quiet,#tutor .explainPage'))void stop();
  },true);
  document.addEventListener('submit',e=>{
    if(active&&e.target.closest?.('#tutor'))void stop();
  },true);
  const observer=new MutationObserver(()=>{
    if(active&&(!active.section.isConnected||active.tutor&&!active.tutor.isConnected||!active.tutor&&$('#tutor .original')))detach();
  });
  observer.observe(document.body,{childList:true});
  observer.observe(document.getElementById('scroll'),{childList:true});
  return {start,stop,toggle,pause,receive,state,readingSection:()=>active&&!active.paused?active.section.id.slice(2):null};
})();

