'use strict';
const Backup=(()=>{
  let generation=0;
  const control=(action,label,style='link')=>'<button type="button" class="'+style+'" data-backup="'+action+'">'+safe(label)+'</button>';
  const label=s=>new Date(s.time).toLocaleString('zh-CN',{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const detail=s=>(s.local?'恢复前本机副本':'自选文件夹')+' · '+(s.size>1048576?(s.size/1048576).toFixed(1)+' MB':Math.ceil(s.size/1024)+' KB');
  function render(status,note=''){
    const snapshots=[...(status.snapshots||[]),...(status.local||[])];
    function list(local){
      return snapshots.map((s,i)=>s.local===local?control('read:'+i,'','row').replace('</button>','<span>'+safe(label(s))+'<small>'+safe(detail(s))+'</small></span></button>'):'').join('');
    }
    const config=status.configured?'当前文件夹 · '+safe(status.folder)+' / '+safe(status.directoryName||'Luma-Backups'):'请选择自己在 iCloud 云盘中的私人文件夹。普通本地文件夹不会自动上传。';
    const had=status.snapshots?.length>0;
    show('<div id="backupPane"><h2>备份与恢复</h2><p>'+config+'</p>'+
      '<p class="dim">保存进度、笔迹、模考记录和自己导入的单元及试卷。讲解便签仅留在本机。备份不含内置原件、密钥、聊天或录音。文件未单独加密，请勿选择共享目录。</p>'+
      '<p class="dim">启用后每天首次保存进度时备份一次，保留本机在该目录最近 7 份，手动备份也计入。云端同步状态以 Finder 为准。</p>'+
      (status.enabled?'<p>每日自动备份已开启</p>':'')+
      (status.problem?'<p class="bad" role="alert">'+safe(status.problem)+'</p>':'')+
      (note?'<p role="status">'+safe(note)+'</p>':'')+
      '<div class="foot">'+control('choose',status.configured?'更换文件夹':'选择文件夹',status.configured?'link':'primary')+
      (status.configured?control('save','立即备份'):'')+
      (status.enabled?control('disable','停用自动备份'):status.configured?control('enable','开启每日备份','primary'):'')+'</div>'+
      (had?'<hr><h3>选择要恢复的备份</h3>'+list(false):status.configured?'<p class="dim">此目录还没有可用的备份。</p>':'')+
      (status.local?.length?'<hr><h3>恢复前的本机记录</h3>'+list(true):'')+
      '<div class="foot">'+control('status','刷新')+'</div></div>');
    function bind(snapshot){
      const pane=$('#backupPane');
      pane.onclick=async event=>{
        const op=event.target.closest('[data-backup]')?.dataset.backup;
        if(!op)return;
        const [action,index]=op.split(':');
        if(action==='cancel')return render(status);
        if(action==='read'){
          const s=snapshots[Number(index)];
          pane.innerHTML='<h2>恢复这份记录？</h2><p>'+safe(label(s))+'　'+safe(detail(s))+'</p>'+
            '<p>当前进度会先另存到本机，再替换为这份备份。已有导入资料保留，不覆盖同名原件。本机已删除的交卷不会因这次恢复而重新出现。恢复后 Lumo 将重新打开学习页。</p>'+
            '<p class="dim">'+(s.local?'便签也会恢复到这份本机副本的状态。':'保留本机便签，不导入其他设备的便签。')+'</p>'+
            '<div class="foot">'+control('cancel','取消')+control('restore','确认恢复','primary')+'</div>';
          bind(s);return;
        }
        const token=++generation;
        pane.querySelectorAll('button').forEach(b=>b.disabled=true);
        const message=document.createElement('p');message.textContent='正在处理…';message.setAttribute('role','status');pane.prepend(message);
        try{
          if(['save','enable','restore'].includes(action))await save(true);
          const result=await host('backup',{action,...(snapshot?{name:snapshot.name,local:snapshot.local}:{})});
          if(action==='restore'){location.reload();return;}
          if(token===generation&&panel.open&&pane.isConnected)
            render(result||status,result?({save:'已写入所选文件夹。',disable:'已停用。已有备份保留。',enable:'已开启每日备份。'})[action]:'');
        }catch(e){
          if(token===generation&&panel.open&&pane.isConnected)render(status,String(e.message||e));
        }
      };
    }
    bind();
  }
  async function open(){
    const token=++generation;
    show('<div id="backupPane"><h2>备份与恢复</h2><p role="status">正在读取备份目录…</p></div>');
    const pane=$('#backupPane');
    try{
      const status=await host('backup',{action:'status'});
      if(token===generation&&panel.open&&pane.isConnected)render(status);
    }catch(e){
      if(panel.open&&pane.isConnected)render({problem:String(e.message||e)});
    }
  }
  return {open};
})();
if(typeof module!=='undefined')module.exports=Backup;
