'use strict';
// A pin is transient UI. Its text, layout and search results must never
// become part of the course DOM's reading or dictation content.
const Memo=(()=>{
  let current=null,raf=0;
  function close(focus=false){
    const item=current;if(!item)return;
    current=null;cancelAnimationFrame(raf);raf=0;
    document.removeEventListener('scroll',track,true);
    window.removeEventListener('resize',track);
    item.watch?.disconnect();if(!globalThis.Surfaces?.fold(item.el))item.el.remove();
    item.pin.setAttribute('aria-expanded','false');
    if(focus&&item.pin.isConnected)item.pin.focus({preventScroll:true});
  }
  function track(e){
    if(!current||e?.target===current.el||current.el.contains(e?.target instanceof Node?e.target:null)||raf)return;
    raf=requestAnimationFrame(()=>{raf=0;position(true);});
  }
  function position(follow){
    if(!current)return;
    const {pin,el}=current;
    if(!pin.isConnected||!el.isConnected)return close();
    const r=pin.getBoundingClientRect(),block=pin.parentElement.getBoundingClientRect();
    if(follow&&(block.bottom<0||block.top>innerHeight))return close();
    const pad=14,gap=10,w=innerWidth,h=innerHeight;
    const side=w-r.right-gap-pad;
    const right=side>=290;
    const width=Math.min(354,right?side:w-2*pad);
    // On a small screen leave the tapped line visible. Use the side with
    // more room above/below it. The lesson's scroll position never changes.
    const center=Math.max(pad,Math.min(h-pad,(r.top+r.bottom)/2));
    const below=center<h*.5;
    const limit=right?h-pad*2:Math.max(116,below?h-pad-r.bottom-gap:r.top-gap-pad);
    el.style.width=width+'px';
    el.style.maxHeight=Math.min(h-pad*2,limit)+'px';
    const x=right?r.right+gap:Math.min(w-pad-width,Math.max(pad,r.right-width));
    const y=right?center-46:below?r.bottom+gap:r.top-gap-el.offsetHeight;
    el.style.left=x+'px';el.style.top=Math.max(pad,Math.min(h-pad-el.offsetHeight,y))+'px';
    el.style.transformOrigin=right?'left 34px':below?'right top':'right bottom';
  }
  function open(s,pin,note,ask){
    const same=current?.pin===pin;close();if(same)return;
    const el=document.createElement('aside');
    globalThis.Surfaces?.stop('memo');el.id='memo';el.dataset.id=s.id;el.dataset.anchor=note.anchor;
    el.setAttribute('aria-label','讲解便签 · '+s.title);
    el.innerHTML='<header><small>'+safe(s.title)+(note.day?'　'+safe(note.day):'')+'</small><button class="fold" aria-label="收起便签">−</button></header>'+
      '<p>'+rich(note.text)+'</p><button class="link more">追问</button>';
    const keyboard=document.activeElement===pin&&pin.matches(':focus-visible');
    current={el,pin};
    el.querySelector('.fold').onclick=()=>close(true);
    el.querySelector('.more').onclick=()=>{close();ask();};
    document.body.append(el);pin.setAttribute('aria-expanded','true');
    position(false);
    document.addEventListener('scroll',track,true);
    window.addEventListener('resize',track);
    if(typeof ResizeObserver!=='undefined'){
      current.watch=new ResizeObserver(()=>track());current.watch.observe(pin.parentElement);
    }
    if(keyboard)el.querySelector('.fold').focus({preventScroll:true});
  }
  function entries(books,state,read){
    const items=[];
    for(const b of books){
      const rec=state.units[b.id];if(!rec?.notes)continue;
      for(const s of b.sections){
        for(const note of read(s.id,rec).values()){
          items.push({b,s,note,query:[b.subject,b.title,s.title,note.text].join(' ').toLowerCase()});
        }
      }
    }
    return items.sort((a,b)=>String(b.note.day||'').localeCompare(String(a.note.day||'')));
  }
  function list(items){
    if(!items.length)return;
    show('<h2>讲解便签</h2><div id="memoList"><input type="search" aria-label="搜索讲解便签" placeholder="搜索科目、单元或讲解内容" autocomplete="off">'+
        '<small role="status"></small><div class="results"></div></div><div class="foot">'+act('stars','返回收藏','link')+'</div>');
    const field=$('#memoList input'),box=$('#memoList .results');
    function render(limit=30){
      const words=field.value.trim().toLowerCase().split(/\s+/);
      const matches=items.filter(x=>words.every(w=>x.query.includes(w)));
      $('#memoList small').textContent=matches.length?'本机 · '+matches.length+' 张':'没有找到匹配的便签';
      box.replaceChildren();
      for(const {b,s,note} of matches.slice(0,limit)){
        const btn=document.createElement('button');btn.className='row';
        btn.innerHTML='<span><small>'+safe(b.subject+' / '+b.title+' / '+s.title)+'</small><span>'+safe(note.text)+'</span></span>';
        btn.onclick=()=>{
          switchTo(b.id,'book','s-'+s.id);
          const pin=$$('#s-'+s.id+' .notePin').find(p=>p.dataset.anchor===note.anchor);
          if(!pin)return toast('暂时无法定位原文。');
          pin.scrollIntoView({block:'center'});pin.focus({preventScroll:true});pin.click();
          snapshot();save(true);
        };
        box.append(btn);
      }
      if(matches.length>limit){
        const next=document.createElement('button');next.className='link';next.textContent='查看更多';
        next.onclick=()=>{render(limit+30);box.children[limit]?.focus();};
        box.append(next);
      }
    }
    field.oninput=()=>render();render();field.focus();
  }
  return {open,close,entries,list,refresh:()=>position(true)};
})();
