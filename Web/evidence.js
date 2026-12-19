'use strict';
// Local checks are attached to a submitted answer. Imported course metadata
// cannot grant its own questions verified status. CourseProof.transfer only
// migrates answers when the entire question, including the source, matches.
const Evidence=(()=>{
 const suspect=/模拟|仿真|押题|猜题|原创题|预测卷|样卷|改编|自编|自拟|练习卷|一模|二模|三模|不详|来源不明|未经核实|假题|回忆版|待核实|隔离测试/i;
 const plain=(v,size)=>typeof v==='string'&&v.trim().length>0&&v.length<=size&&!/[\u0000-\u001f\u007f]/u.test(v);
 const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v);
 const norm=v=>typeof v==='string'?v.normalize('NFC').replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).trim().replace(/[ \t\u3000]+/g,' '):'';
 function eligible(q,a){
   return !!(q&&a&&a.done===true&&a.first&&!a.written&&!a.flagged&&!q.flagged&&q.kind!=='written'&&
     !q.sealed&&!q.simulation&&!q.quarantine&&Array.isArray(q.options)&&Number.isInteger(q.key)&&
     q.key>=0&&q.key<q.options.length&&typeof q.source==='string'&&q.source.trim()&&
     typeof q.evidence==='string'&&q.evidence.trim()&&!suspect.test(q.source));
 }
 function error(p,q){
   if(!p||!plain(p.topic,60)||suspect.test(p.topic))return '请填写这道题具体考查的知识点。';
   if(!plain(p.paper,120)||!/(?:19|20)\d{2}/.test(p.paper)||p.paper.replace(/\s/g,'').length<7||suspect.test(p.paper))return '请写明考试年份和原卷全名。模拟、改编和来源不明的题不参与。';
   if(!plain(p.number,18)||!/^[1-9]\d{0,3}(?:[.-]\d{1,3})?$/.test(p.number))return '请填写题号，如 12 或 12.2。';
   if(!plain(p.source,180)||p.source.length<4||suspect.test(p.source))return '请写清可回查的原卷位置，如文件名和页码。';
   if(!plain(p.answer,180)||p.answer.length<4||suspect.test(p.answer))return '请单独记录答案文件和对应位置。';
   if(p.checked!==true||!date(p.day))return '核对过原卷、题面和答案出处后，才能纳入统计。';
   if(p.key!==q.key)return '所选答案和本题收录的答案不一致。请核对选项顺序，有疑问请在原题点「有问题」。';
   return '';
 }
 function get(state,b,q){
   const a=state?.units?.[b.id]?.answers?.[q.id],p=a?.originProof;
   if(!eligible(q,a)||!p||p.version!==1||p.subject!==b.subject||error(p,q))return null;
   return {...p};
 }
 function draft(raw,b,q,a,today){
   if(!eligible(q,a))throw Error('仅能核对当前已提交且未隔离的单选题。');
   const p={version:1,day:today,subject:b.subject,checked:raw.checked===true,key:raw.key};
   for(const key of ['topic','paper','number','source','answer'])p[key]=norm(raw[key]);
   const reason=error(p,q);
   if(reason)throw Error(reason);
   return p;
 }
 function list(all,state){
   const result=[];
   for(const b of all)for(const q of b.questions){
     const a=state.units[b.id]?.answers?.[q.id];
     if(eligible(q,a))result.push({b,q,a,proof:get(state,b,q)});
   }
   return result;
 }
 // Filename matches are hints for the user, never automatic verification.
 function matches(files,subject,references){
   const tidy=v=>norm(v).replace(/\s+/g,'').toLowerCase();
   const ref=tidy(references);
   return files.filter(f=>f.subject===subject&&typeof f.name==='string'&&f.name.length>4&&ref.includes(tidy(f.name)));
 }
 function offerFiles(form,b,q){
   const list=form.querySelector('.originFind');
   if(!list)return;
   const button=list.querySelector('button'),out=list.querySelector('div');
   button.onclick=async()=>{
     button.disabled=true;out.textContent='正在匹配文件名…';
     try{
       const index=await host('sourceIndex');
       if(!panel.open||!form.isConnected)return;
       const candidates=matches(index.files,b.subject,q.source+' '+q.evidence);
       out.textContent=candidates.length?'仅按文件名匹配，请对照内容。':'没有找到同名文件，可在资料库另查。';
       for(const file of candidates){
         const reveal=document.createElement('button');
         reveal.type='button';reveal.className='link';reveal.textContent=file.pack+'　'+file.name+'　定位 ↗';
         reveal.onclick=async()=>{
           try{await host('sourceReveal',{id:file.id});}
           catch{out.textContent='原件可能已移动，请重新查找。';}
         };
         out.append(reveal);
       }
     }catch{out.textContent='目录未能打开，请检查文件权限。';}
     finally{button.disabled=false;}
   };
 }
 function open(){
   const rows=list(books,st);
   const topics=[...new Set(rows.map(x=>x.b.subject))];
   const options=topics.map((s,i)=>`<option value="${i}">${safe(s)}</option>`).join('');
   show(`<div class="originPage">
      <button data-act="history" class="link">‹ 学习记录</button>
      <h2>核对题源</h2>
      <p>只列已交的单选题。请对照原卷和答案，自行核实后再计入考点。缺出处可以先放着。</p>
      ${rows.length?`<div class="originFilters"><input id="originQuery" type="search" aria-label="查找题目" placeholder="搜题干、单元或考点"><select id="originSubject" aria-label="科目"><option value="">所有科目</option>${options}</select>
      <select id="originStatus" aria-label="核对进度"><option value="">全部</option><option value="open">未核对</option><option value="done">已核对</option></select></div>
      <div id="originCount" role="status"></div><div id="originItems"></div><button type="button" id="originMore" class="link">再显示 15 题</button>`:
      '<p class="originEmpty">暂无可核对的题。待核、封存、模拟和书面题均不参与。</p>'}</div>`);
   panel.classList.add('origin');
   if(!rows.length)return;
   const query=$('#originQuery'),subject=$('#originSubject'),status=$('#originStatus');
   const container=$('#originItems'),more=$('#originMore');
   let limit=15,scroll=0;
   function filter(){
     const key=norm(query.value).toLowerCase();
     const hits=rows.filter(({b,q,proof})=>{
       if(subject.value!==''&&b.subject!==topics[+subject.value])return false;
       if(status.value&&!!proof!==(status.value==='done'))return false;
       return !key||[b.subject,b.title,q.source,q.stem,proof?.topic,proof?.paper].some(v=>v&&norm(v).toLowerCase().includes(key));
     });
     $('#originCount').textContent='共 '+hits.length+' 道 · 已核对 '+hits.filter(r=>r.proof).length+' 道';
     container.innerHTML=hits.slice(0,limit).map(({b,q,proof},i)=>`<button class="originItem" data-origin="${i}"><span><small>${safe(b.subject)}　${safe(q.source)}</small><strong>${safe(q.stem)}</strong></span><span>${proof?'已核对':'核对'}　›</span></button>`).join('')||'<p class="originEmpty">没有匹配的题目。</p>';
     more.hidden=limit>=hits.length;
     container.onclick=e=>{
       const btn=e.target.closest('[data-origin]');if(!btn)return;
       scroll=panel.scrollTop;
       edit(hits[+btn.dataset.origin],btn);
     };
   }
   const refresh=()=>{limit=15;filter();};
   query.oninput=refresh;subject.onchange=status.onchange=refresh;
   more.onclick=()=>{limit+=15;filter();container.children[limit-15]?.focus();};
   function edit(row,opener){
     const {b,q,a,proof}=row;
     const parent=$('.originPage');
     parent.hidden=true;
     const field=(title,name,placeholder,max)=>`<label>${title}<input name="${name}" maxlength="${max}" required value="${safe(proof?.[name]||'')}" placeholder="${placeholder}" ${name==='topic'?'list="originTopics"':''}></label>`;
     const common=[...new Set(rows.filter(r=>r.b.subject===b.subject&&r.proof).map(r=>r.proof.topic))];
     panel.insertAdjacentHTML('beforeend',`<form id="originForm" autocomplete="off">
       <button type="button" id="originBack" class="link">‹ 返回列表</button>
       <h2>${safe(b.subject)} · ${safe(b.title)}</h2>
       <p class="originStem">${safe(q.stem)}</p>
       <details><summary>查看收录位置与原题材料</summary>
       <p>${safe(q.source)}</p><p>${safe(q.evidence)}</p>
       ${q.material?`<p>${safe(q.material.text)}</p><img src="data:image/png;base64,${q.material.png}" alt="${safe(q.material.alt)}"><small>${safe(q.material.caption)}</small>`:''}</details>
       ${Vaults.personal()?'<div class="originFind"><button type="button" class="link">在本地查找同名原件</button><div role="status"></div></div>':''}
       <div class="originPair">${field('原卷全名','paper','含年份、地区和考试名称',120)}${field('原题号','number','如 12',18)}</div>
       ${field('原题出处','source','原卷文件与页码',180)}
       ${field('答案出处','answer','答案文件与页码或题号',180)}
       ${field('主要考点','topic','相同考点请用同一个名称',60)}
       <datalist id="originTopics">${common.map(v=>'<option value="'+safe(v)+'"></option>').join('')}</datalist>
       <fieldset><legend>对照原卷答案，选出本题中相同的选项</legend>
       ${q.options.map((v,i)=>`<label><input type="radio" name="key" required value="${i}"> ${letter(i)}　${safe(v)}</label>`).join('')}</fieldset>
       <label class="originCheck"><input type="checkbox" name="checked" required>我已核对原卷、题号、图文和答案，确认这是未经改编的真题。</label>
       <p id="originError" role="alert"></p>
       <div class="foot">${proof?'<button type="button" id="revokeOrigin">撤销核对</button>':''}<button class="primary" type="submit">保存核对结果</button></div>
       </form>`);
     panel.scrollTop=0;
     const form=$('#originForm');
     offerFiles(form,b,q);
     const back=()=>{
       form.remove();parent.hidden=false;filter();
       const next=container.querySelector('[data-origin="'+opener.dataset.origin+'"]')||query;
       next.focus({preventScroll:true});panel.scrollTop=scroll;
     };
     $('#originBack').onclick=back;
     function apply(p){
       if(!form.isConnected||st.units[b.id]?.answers?.[q.id]!==a)return;
       if(p)a.originProof=p;else delete a.originProof;
       row.proof=get(st,b,q);
       save(true);back();
     }
     form.onsubmit=e=>{
       e.preventDefault();
       const f=new FormData(form);
       try{
         const p=draft({...Object.fromEntries(f),key:f.has('key')?Number(f.get('key')):-1,checked:f.get('checked')==='on'},b,q,a,day());
         apply(p);
       }catch(err){$('#originError').textContent=err.message;}
     };
     if(proof)$('#revokeOrigin').onclick=()=>apply(null);
     form.querySelector('#originBack').focus({preventScroll:true});
   }
   filter();
 }
 return {get,draft,list,eligible,open,matches};
})();
if(typeof module!=='undefined')module.exports=Evidence;
