'use strict';
// Answer visibility is intentionally session-local; "seen before submission" is not.
const Answers = (() => {
  const min=80,max=180;
  // Keep a derivation, a quotation and its paired clauses together. In
  // particular, a decimal point is never a sentence delimiter here.
  function shortReason(text){
    const boundary=text.indexOf('。')+1;
    if(!boundary||boundary===text.length||/[“”‘’（）()「」【】<>$*=＝×÷√{}]/u.test(text))return [text,''];
    const first=text.slice(0,boundary),more=text.slice(boundary).trim();
    if(!more||first.length<8||/^(?:原卷|答案|故选|选项|应选)/u.test(first)||
       /^(?:因此|所以|于是|根据|由|可见|生成物|转化|两者|其|这|则|即|故|说明|符合|但|而|再)/u.test(more))return [text,''];
    return [first,more];
  }
  function choiceBody(q,a){
    const clean=a.done&&a.first?.guess===false&&a.first.pick===q.key&&a.pick===q.key&&
      !a.peeked&&!a.retryPeeked&&!a.skipped;
    const [why,rest]=clean?shortReason(q.reason):[q.reason,''];
    const other=[rest,q.detail].filter(part=>part&&part!==why).map(part=>'<p>'+rich(part)+'</p>').join('');
    const reason='<p>'+rich(why)+'</p>';
    if(!other)return reason;
    if(clean)return reason+'<details class="fullReason"><summary>完整解析</summary>'+other+'</details>';
    return reason+(a.done?'<span class="answerSteps">关键步骤与辨析</span>':'')+other;
  }
  function seen(a){
    return a.peeked?'首次提交前已查看答案':a.retryPeeked?'重试前已查看答案，保留首次作答':'';
  }
  function hint(q,text){
    if(!text||text===q.reason||text===q.detail)return '';
    const key=q.options[q.key].trim(),plain=text.normalize('NFKC').replace(/[\s*]/g,'');
    // Do not turn an imported answer label or verbatim choice into a hint.
    if(/(?:答案|正确项|故选|应选|选择|选项|选)(?:是|为|选)?[:：]?[A-I](?![a-z])/iu.test(plain)||
       /(?:^|[^a-z])[A-I](?:项)?(?:是|为)?(?:正确|符合题意)/iu.test(plain))return '';
    const normalized=key.normalize('NFKC').replace(/\s/g,'');
    const bare=plain.replace(/[。.!！]+$/u,'');
    if(bare===normalized||bare.toUpperCase()==='ABCDEFGHI'[q.key]||
       (normalized.length>1&&plain.includes(normalized)))return '';
    return text;
  }
  function markup(id,body) {
    return `<div class="explain">
      <div class="explainBar">
        <button class="reveal" aria-expanded="false" aria-controls="answer-${id}"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg><span>显示答案</span></button>
        <div class="answerZoom" role="group" aria-label="解析字号" hidden>
          <button data-delta="-10" aria-label="缩小解析" title="缩小解析">−</button>
          <button data-delta="0" aria-label="恢复解析字号" title="恢复解析字号">100%</button>
          <button data-delta="10" aria-label="放大解析" title="放大解析">＋</button>
        </div>
      </div>
      <div class="explanation" id="answer-${id}" hidden>${body}</div>
    </div>`;
  }
  function scale(box,percent){
    const zoom=Math.min(max,Math.max(min,percent));
    box.style.setProperty('--answer-size',zoom+'%');
    box.querySelector('[data-delta="0"]').textContent=zoom+'%';
    box.querySelector('[data-delta="-10"]').disabled=zoom<=min;
    box.querySelector('[data-delta="10"]').disabled=zoom>=max;
  }
  function setOpen(box,open) {
    const toggle=box.querySelector('.reveal');
    toggle.setAttribute('aria-expanded',String(open));
    const key=open&&box.querySelector('.choiceKey')?.textContent;
    toggle.querySelector('span').textContent=key||(open?'收起答案':'显示答案');
    toggle.setAttribute('aria-label',key?key+'，收起答案':open?'收起答案':'显示答案');
    toggle.setAttribute('title',open?'收起答案':'显示答案');
    box.querySelector('.explanation').hidden=!open;
    box.querySelector('.answerZoom').hidden=!open;
    if(!open){
      const detail=box.querySelector('.fullReason');
      if(detail)detail.open=false;
    }
  }
  function handle(button){
    const box=button.closest('.explain');
    if(!box||button.isConnected===false)return;
    const body=box.querySelector('.explanation');
    const q=box.closest('.question');
    const start=box.getBoundingClientRect().top;
    if(button.classList.contains('reveal')){
      const opening=body.hidden;
      if(opening&&q){
        const index=Number(q.dataset.q);
        const item=book.questions[index];
        if(st.route!=='quiz'||!item||q.id!=='q-'+item.id||u.answers[item.id]?.flagged)return;
        focusQ=index;
        const a=u.answers[item.id]??={};
        Core.answer(a,'peek',item);
        const status=q.querySelector('.seen');
        status.textContent=seen(a);status.hidden=!status.textContent;
      }
      if(!opening && !q)host('stop');
      setOpen(box,opening);
    }else{
      const delta=Number(button.dataset.delta);
      const current=parseInt(box.style.getPropertyValue('--answer-size'))||100;
      scale(box,delta?current+delta:100);
    }
    Drawing.paint();
    // Preserve the trigger's screen position. When it is at the bottom, reveal just
    // enough of the answer for the next line to be readable.
    const top=box.getBoundingClientRect().top;
    page.scrollTop+=top-start;
    if(!body.hidden){
      const r=body.getBoundingClientRect();
      const viewport=page.getBoundingClientRect();
      const missing=r.top+Math.min(142,r.height)+24-viewport.bottom;
      if(missing>0 && start>viewport.top+90)page.scrollTop+=Math.min(missing,start-viewport.top-60);
    }
    progress();snapshot();save(true);
  }
  return {markup,setOpen,handle,scale,seen,choiceBody,hint};
})();
