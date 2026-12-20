// Run Family/Reader/build.py or use the self-contained reader in a built iOS app.
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:320,height:700},hasTouch:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(pathToFileURL(process.argv[2]).href);
  for(const model of ["motion","refs","levels","oxygen","trace"]){
   await p.evaluate(model=>lesson({model,body:["位移 $\\Delta x=x_2-x_1$。"],table:[["量","单位"],["$v_0$","m/s"]],after:["**小结**"]},19),model);
   assert.equal(await p.locator("math").count(),2);
   assert.equal(await p.locator(".model").count(),1);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),model);
   if(model==="motion"){
    await p.locator('input[type=range]').press('End');
    assert.match(await p.innerText(".model"),/6 [+] 8 = 14 m.*-2 m/s);
   }
   console.log("PASS",model);
  }
  await p.evaluate(()=>lesson({body:[],demo:{caption:"测试",format:"xyz",data:btoa("2\nsample\nO 0 0 0\nO 1 0 0")}},18));
  assert.equal(await p.locator('canvas').count(),1);
  await p.getByText("隐藏标签").tap({timeout:2000});
  await p.getByText("放大").tap({timeout:2000});
  await p.getByText("复位").tap({timeout:2000});
  await p.evaluate(()=>{
   window.sections=['motion','oxygen','trace'].map((model,i)=>({model,title:'Topic '+i,subject:'Test',unit:'Demo',body:['$x_2-x_1$'],after:['end '+i]}));
   sections[1].table=[['Column','Measure'],...Array.from({length:55},(_,i)=>['R'+i,'$a^2$'])];
   readBook('Test',sections,19);
  });
  assert.equal(await p.locator('main>section').count(),3);
  await p.locator('.motion input').press('End');
  assert.match(await p.innerText('.motion .result'),/14 m/);
  await p.locator('.trace [data-dir="1"]').tap({timeout:3000});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.setViewportSize({width:595,height:842});
  const total=await p.evaluate(()=>paperBook('Test',sections));
  assert(total>=3);
  const pages=await p.evaluate(async()=>{
   const values=[];
   for(let i=0;i<root.children.length;i++){
    await sheetAt(i);const node=root.children[i];
    values.push([node.querySelectorAll('article>table tr td:first-child').length,node.querySelectorAll('article>table tr th').length,
     node.querySelector('article').getBoundingClientRect().bottom < node.querySelector('footer').getBoundingClientRect().top,node.querySelectorAll("figure").length]);
   }
   return values;
  });
  assert.equal(pages.reduce((s,p)=>s+p[0],0),55);
  assert.equal(pages.reduce((s,p)=>s+p[3],0),3);
  assert(pages.every(([n,h,fit])=>fit&&(!n||h===2)));
  assert.equal(await p.locator('main button,main input,main a').count(),0);
  await p.evaluate(()=>{
   window.notes=[{...sections[0],body:[],recitation:[{label:'返回原点',statement:'位移为零。',keyword:'零',evidence:'位移为零。'}]}];
   readBook('复习',notes,19);
  });
  await p.getByText('遮住关键词').tap({timeout:3000});
  assert.equal(await p.locator('.hideWords .memoryKey').count(),1);
  assert.equal(await p.getByText('核对原文').count(),0);
  await p.locator('.memoryKey').tap();
  assert.equal(await p.locator('.memoryKey.reveal').count(),1);
  await p.evaluate(()=>paperBook('复习',notes));
  assert.equal(await p.locator('main .emptyLine,main .answers').count(),0);
  assert.equal(await p.locator('.memoryRow .lead').textContent(),'返回原点');
  await p.evaluate(()=>{
    const extra={label:'例·折返',statement:'回到出发点时位移为零。',keyword:'零'};
    paperBook('运动',[{...notes[0],recitation:[...notes[0].recitation,extra]}]);
  });
  assert.equal(await p.locator('.detail .noteKind').textContent(),'例');
  assert.equal(await p.locator('.detail .lead').textContent(),'折返');
  assert(await p.evaluate(()=>recallText('$v̄=Δx/Δt$').includes('<math')));
  assert.equal(await p.locator('.memoryRow').first().evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  await p.evaluate(()=>paperBook('复习',notes,true));
  assert.equal(await p.locator('main .emptyLine').count(),1);
  assert.equal(await p.locator('main .answers').count(),1);
  assert.equal(await p.locator('main input,main button,main a').count(),0);
  assert(!(await p.locator('main').textContent()).includes('打开本节'));
  console.log('PASS continuous document, cloze, clean default, optional practice, repeated headers, print margins, static diagrams');
  assert.deepEqual(errors,[]);
  console.log("PASS small viewport, formulas, table, interactive geometry");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
