'use strict';
const Quick=(()=>{
  let menu=null,sequence=0;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  // Prefer a side of the character. At the centre of a narrow window
  // move the entire strip above/below it instead of covering the face.
  function position(rect,w,h,width,height){
    const edge=10,gap=6,roomL=rect.left-gap-edge,roomR=width-rect.right-gap-edge;
    const cx=(rect.left+rect.right)/2,cy=(rect.top+rect.bottom)/2;
    const side=Math.max(roomL,roomR)>=w;
    const left=side?(roomL>roomR?rect.left-w-gap:rect.right+gap):cx-w/2;
    const top=side?cy-h/2:cy<height/2?rect.bottom+gap:rect.top-gap-h;
    const x=clamp(left,edge,width-w-edge),y=clamp(top,edge,height-h-edge);
    return {x,y,ox:clamp(cx-x,0,w),oy:clamp(cy-y,0,h)};
  }
  function place(){
    if(!menu)return;
    const current=menu,{bear,el,token}=current;
    if(!bear.isConnected||!el.isConnected)return hide();
    const p=position(bear.getBoundingClientRect(),el.offsetWidth,el.offsetHeight,innerWidth,innerHeight);
    Object.assign(el.style,{left:p.x+'px',top:p.y+'px',transformOrigin:p.ox+'px '+p.oy+'px'});
    const n=++current.update;
    const read=Aloud.state(),selected=[...el.querySelectorAll('[data-pick]')].indexOf(document.activeElement);
    host('quickShow',{...glassColors(),x:p.x,y:p.y,ox:p.ox,oy:p.oy,w:el.offsetWidth,h:el.offsetHeight,token,selected,
      help:current.help,read:read?(read.paused?'resume':'pause'):''}).catch(()=>false).then(ok=>{
        if(menu!==current||n!==current.update)return;
        el.classList.toggle('nativeGlass',!!ok);el.classList.remove('preparing');
      });
  }
  function hide(focus=false){
    if(!menu)return false;
    const {el,bear,events,token}=menu;menu=null;
    void host('quickHide',{token}).catch(()=>{});
    events.abort();if(!globalThis.Surfaces?.fold(el))el.remove();bear.setAttribute('aria-expanded','false');
    if(focus&&bear.isConnected)bear.focus({preventScroll:true});
    return true;
  }
  function toggle(bear,onPick,keyboard){
    if(hide()||!bear||st.route!=='book'||panel.open||Exam.visible())return;
    Memo.close();
    const el=document.createElement('div'),events=new AbortController(),signal=events.signal;
    menu={bear,el,events,token:String(++sequence),update:0,help:'',choose};
    el.className='preparing';
    globalThis.Surfaces?.stop('lumaChoices');el.id='lumaChoices';el.setAttribute('role','toolbar');el.setAttribute('aria-label','Lumo 学习工具');
    bear.setAttribute('aria-expanded','true');
    const mic='<path d="M9 6a3 3 0 0 1 6 0v6a3 3 0 1 1-6 0zM5.5 11a6.5 6.5 0 1 0 13 0M12 18.5V22M9 22h6"/>';
    const keyboardIcon='<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.2m3.7 0h.2m3.7 0h.2m3.7 0h.2M6 12h.2m3.7 0h.2m3.7 0h.2m3.7 0h.2M8 15.3h8"/>';
    const svg=path=>'<svg class="shape" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.65">'+path+'</svg>';
    const choices=[['voice','语音提问',svg(mic)],['type','打字提问',svg(keyboardIcon)],['explain','讲整页',icon('book')],['read',Aloud.state()?(Aloud.state().paused?'继续朗读':'暂停朗读'):'朗读原文',icon('speaker')]];
    el.innerHTML='<div class="quickRow">'+choices.map(([op,label,img],i)=>'<button type="button" tabindex="'+(i?-1:0)+'" data-pick="'+op+'" title="'+label+'" aria-label="'+label+'">'+img+'</button>').join('')+'</div><div class="quickHelp" hidden><small role="status"></small><button class="link" type="button"></button></div>';
    floating.append(el);place();
    const buttons=Array.from(el.querySelectorAll('[data-pick]'));
    function choose(op){
      if(menu?.el!==el)return;
      if(st.route!=='book'||panel.open||Exam.visible())return hide();
      if(op==='setup'&&menu.help){el.querySelector('.quickHelp button').click();return;}
      if(!choices.some(([id])=>op===id))return;
      const audio=op==='read';
      if(audio?!CloudVoice.ready():!Tutor.enabled('chat')){
        const box=el.querySelector('.quickHelp'),link=box.querySelector('button');
        menu.help=audio?'voiceSet':'aiSettings';box.hidden=false;
        box.querySelector('small').textContent=audio?'请先在设置中开启朗读。':'提问和讲解需要先设置文字模型。';
        link.textContent=audio?'设置语音':'设置模型';
        link.onclick=()=>{hide();action(audio?'settings:voice':'aiSettings').catch(failure);};
        place();if(el.contains(document.activeElement))link.focus({preventScroll:true});
        return;
      }
      hide();onPick(op);
    }
    buttons.forEach(b=>b.onclick=()=>choose(b.dataset.pick));
    el.addEventListener('focusin',e=>{
      if(buttons.includes(e.target))buttons.forEach(b=>b.tabIndex=b===e.target?0:-1);
      place();
    },{signal});
    const outside=e=>{if(!el.contains(e.target)&&!bear.contains(e.target))hide();};
    document.addEventListener('pointerdown',outside,{capture:true,signal});
    document.addEventListener('focusin',outside,{signal});
    document.addEventListener('keydown',e=>{
      if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hide(true);return;}
      const dir=['ArrowRight','ArrowDown'].includes(e.key)?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:0;
      if(e.key==='Home'||e.key==='End'){
        e.preventDefault();e.stopImmediatePropagation();
        buttons[e.key==='Home'?0:buttons.length-1].focus({preventScroll:true});return;
      }
      if(!dir)return;
      e.preventDefault();e.stopImmediatePropagation();
      const i=buttons.indexOf(document.activeElement);
      buttons[i<0?0:(i+dir+buttons.length)%buttons.length].focus({preventScroll:true});
    },{capture:true,signal});
    window.addEventListener('resize',place,{signal});
    if(keyboard)buttons[0].focus({preventScroll:true});
  }
  function perform(data){if(menu&&menu.token===data?.token)menu.choose(data.op);}
  return {toggle,hide,place,position,perform};
})();
if(typeof module!=='undefined')module.exports=Quick;
