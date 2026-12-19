'use strict';
// The browser owns all tool state and keyboard focus. Only tool geometry and
// display attributes cross this local bridge, never strokes or course text.
globalThis.PenGlass=(()=>{
  let active=null,serial=0;
  function detach(){
    if(!active)return;
    const s=active;active=null;
    s.events.abort();s.watch.disconnect();s.resize.disconnect();
    s.el.classList.remove('nativeGlass','glassPreparing');
    void host('penHide',{token:s.token}).catch(()=>{});
  }
  function blocked(el){
    return !el.isConnected||document.querySelector('dialog[open],#tutor,#memo,#lumaChoices')||
      el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1;
  }
  function actionID(b){
    for(const name of ['pen','color','width','seconds','clear']){
      if(b.dataset[name]!=null)return name+'-'+b.dataset[name];
    }
    return '';
  }
  function refresh(){
    const s=active;if(!s)return;
    if(!s.el.isConnected)return detach();
    const {el,token}=s;
    const version=++s.version;
    function fallback(){
      if(active!==s||version!==s.version)return;
      el.classList.remove('nativeGlass','glassPreparing');
      s.live=false;
      void host('penHide',{token}).catch(()=>{});
    }
    if(blocked(el))return fallback();
    const {x,y,width:w,height:h}=el.getBoundingClientRect();
    const items=[...el.querySelectorAll('button,.sep,.inkConfirm span')].filter(b=>b.getClientRects().length).map(b=>{
      const r=b.getBoundingClientRect(),button=b.tagName==='BUTTON';
      return {id:button?actionID(b):b.matches('.sep')?'divider':'prompt',
        x:r.left-x,y:r.top-y,w:r.width,h:r.height,
        title:b.title||b.textContent.trim(),disabled:!!b.disabled,
        selected:b.getAttribute('aria-pressed')==='true',focus:b.matches(':focus-visible'),
        color:b.querySelector('i')?.style.getPropertyValue('--color')||'',
        weight:b.querySelector('.nibSample')?.getBoundingClientRect().height||0};
    });
    host('penShow',{...glassColors(),token,x,y,w,h,items}).then(ok=>{
      if(active!==s||version!==s.version)return;
      if(!ok)return fallback();
      s.live=true;
      el.classList.add('nativeGlass');el.classList.remove('glassPreparing');
    },fallback);
  }
  function connect(){
    const el=document.getElementById('pens');
    if(!el){detach();return;}
    // A change of tool replaces the rows but should not blink the glass.
    if(active){
      active.watch.disconnect();active.resize.disconnect();active.events.abort();
    }
    const events=new AbortController(),opts={signal:events.signal};
    const watch=new MutationObserver(refresh),resize=new ResizeObserver(refresh);
    active={el,events,watch,resize,version:0,token:String(++serial),live:false};
    el.classList.add('glassPreparing');
    watch.observe(el,{subtree:true,attributes:true,attributeFilter:['disabled','aria-pressed']});
    watch.observe(document.body,{childList:true,attributes:true,attributeFilter:['class']});
    watch.observe(floating,{childList:true});
    watch.observe(panel,{attributes:true,attributeFilter:['open']});
    resize.observe(el);
    window.addEventListener('resize',refresh,opts);
    for(const event of ['focusin','focusout'])el.addEventListener(event,refresh,opts);
    refresh();
  }
  function perform(data){
    if(!active?.live||active.token!==data?.token||blocked(active.el))return;
    const b=[...active.el.querySelectorAll('button')].find(b=>actionID(b)===data.op);
    if(b&&!b.disabled)b.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
  }
  return {connect,perform,refresh,detach};
})();
