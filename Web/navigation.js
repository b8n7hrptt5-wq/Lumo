'use strict';
const Navigation=(()=>{
  let open=null,next=0;
  function hide(){
    if(!open)return;
    const {token,events,observer}=open;open=null;
    observer.disconnect();events.abort();
    panel.classList.remove('navNative','navPending');
    void host('navHide',{token}).catch(()=>{});
  }
  function rows(){return Array.from(panel.querySelectorAll(':scope > .row'));}
  function update(){
    if(!open)return;
    if(!panel.open||!panel.classList.contains('nav'))return hide();
    const state=open,version=++state.version;
    const fallback=()=>{
      if(open!==state||state.version!==version)return;
      panel.classList.remove('navNative','navPending');
      void host('navHide',{token:state.token}).catch(()=>{});
    };
    if(!$('#draftTask')?.hidden||panel.scrollHeight>panel.clientHeight+1||panel.scrollTop)return fallback();
    const {x,y,width:w,height:h}=panel.getBoundingClientRect();
    const entries=rows().map(b=>{
      const rect=b.getBoundingClientRect();
      return {op:b.dataset.act,name:b.querySelector('span').firstChild.textContent,top:rect.top-y,height:rect.height};
    });
    host('navShow',{...glassColors(),x,y,w,h,rows:entries,token:state.token,
      focus:document.activeElement?.matches('.row:focus-visible')?document.activeElement.dataset.act:''})
      .then(ok=>{
        if(open!==state||state.version!==version)return;
        if(!ok)return fallback();
        panel.classList.add('navNative');panel.classList.remove('navPending');
      },fallback);
  }
  function start(){
    const events=new AbortController(),observer=new ResizeObserver(update);
    const opts={signal:events.signal};
    open={events,token:String(++next),observer,version:0};
    panel.classList.add('navPending');
    panel.addEventListener('close',()=>{if(!panel.open)hide();},opts);
    panel.addEventListener('focusin',update,opts);
    window.addEventListener('resize',update,opts);
    panel.addEventListener('keydown',e=>{
      if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();hide();panel.close();return;}
      if(!['Home','End','ArrowDown','ArrowUp'].includes(e.key))return;
      const buttons=[...panel.querySelectorAll('button')].filter(b=>b.offsetHeight&&!b.disabled&&getComputedStyle(b).visibility!=='hidden');
      const i=buttons.indexOf(document.activeElement),n=buttons.length;
      e.preventDefault();
      const index=e.key==='Home'?0:e.key==='End'?n-1:(i+n+(e.key==='ArrowUp'?-1:1))%n;
      buttons[index]?.focus();
    },opts);
    observer.observe(panel);update();
  }
  function perform(data){
    if(!open||!panel.open||data?.token!==open.token||!$('#draftTask')?.hidden)return;
    rows().find(b=>b.dataset.act===data.op)?.click();
  }
  return {hide,update,start,perform};
})();

// A docked navigation column is independent of the modal sheet. In compact
// windows keep the native popover so handwriting still has enough room.
const Sidebar=(()=>{
  const wide=matchMedia('(min-width: 900px)');
  let sidebar;
  function entries(){
    return [['lumaHome','Lumo','lumaFace'],['calendar','日历','calendar'],['books','课程目录','book'],
      ['deadlines','备考倒计时','clock'],['history','学习进度','history'],
      ['graph','知识图谱','graph'],['exam','试卷中心','sheet'],['generatePaper','生成试卷','composePaper'],['review','复习与错题','review'],['cards','背诵与闪卡','cards']]
      .map(([op,label,image])=>row(op,label,'',image)).join('');
  }
  function sync(){
    if(!sidebar)return;
    const current=globalThis.Workspace?.current()||(reader()?'books':'lumaHome');
    for(const b of sidebar.querySelectorAll('.row')){
      if(b.dataset.act===current)b.setAttribute('aria-current','page');
      else b.removeAttribute('aria-current');
    }
    const note=sidebar.querySelector('[data-act=deadlines] small');
    if(note&&globalThis.StudyDesk)note.textContent=StudyDesk.signal();
    sidebar.classList.toggle('hasTools',reader());
  }
  function key(e){
    if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();if(!e.repeat){if(Workspace.current())Workspace.dismiss();else toggle();}return;}
    if(!['Home','End','ArrowDown','ArrowUp'].includes(e.key))return;
    const buttons=[...sidebar.querySelectorAll('button')].filter(b=>b.offsetHeight&&!b.disabled&&getComputedStyle(b).visibility!=='hidden');
    const i=buttons.indexOf(document.activeElement),n=buttons.length;
    e.preventDefault();
    buttons[e.key==='Home'?0:e.key==='End'?n-1:(i+n+(e.key==='ArrowUp'?-1:1))%n]?.focus();
  }
  function toggle(keyboard=false){
    if(!sidebar&&!wide.matches)return false;
    const reading=reader()&&!!page.querySelector('article');
    if(reading){Drawing.end();snapshot();ReaderFocus.hide();}
    if(sidebar){
      const focused=sidebar.contains(document.activeElement);
      if(!globalThis.Surfaces?.fold(sidebar))sidebar.remove();
      sidebar=null;
      if(focused)page.focus({preventScroll:true});
    }else{
      globalThis.Surfaces?.stop('sidebar');
      sidebar=document.createElement('nav');sidebar.id='sidebar';
      sidebar.setAttribute('aria-label','侧边栏');
      sidebar.innerHTML='<div class="railTop">'+
        entries()+'<div id="draftTask" hidden></div></div>'+
        '<div class="railBottom"><div class="friendRow"><button class="railDrawing" data-act="buddies" title="更换侧边栏小人" aria-label="更换侧边栏小人"></button><button class="friendLink" data-act="buddies">换小人</button></div>'+
        row('stars','我的收藏','','bookmark')+row('library','资料库','','library')+
        row('settings','设置','','settings')+'</div>';
      sidebar.querySelector('.railDrawing').style.cssText=Drawing.portrait();
      const library=document.createElement('button');
      library.className='railVault';library.dataset.act='vaults';library.title='切换课程库 ⌘K';
      library.setAttribute('aria-label','切换课程库，当前为'+Vaults.title());
      library.innerHTML='<span>'+safe(Vaults.title())+'</span>'+icon('next');
      sidebar.querySelector('.railTop').append(library);
      sidebar.addEventListener('keydown',key);
      page.before(sidebar);sync();draftTask();
      if(keyboard)sidebar.querySelector('[aria-current]')?.focus({preventScroll:true});
    }
    document.body.classList.toggle('withRail',!!sidebar);
    if(reading){globalThis.ReadingLab?.layout();restore();Drawing.paint();$('#luma')?.reset();progress();}
    globalThis.LumaMotion?.rail(!!sidebar);
    return true;
  }
  wide.addEventListener('change',()=>{if(sidebar&&!wide.matches)toggle();});
  return {toggle,sync,entries};
})();
