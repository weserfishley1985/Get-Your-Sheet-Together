// Browser-only smoke test against the public UI of the same-origin live planner.
// No model, file contents, project name or test results leave this page.
'use strict';
(() => {
 const ui=id=>document.getElementById(id);
 const frame=ui('planner');
 const element=id=>frame.contentDocument?.getElementById(id);
 const query=s=>frame.contentDocument?.querySelector(s);
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 const text=node=>node?.textContent?.trim()||'';
 const number=node=>Number(text(node).replace(/[,\s]/g,'')||'NaN');
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const sides=['roof','wall'];
 const sideLabel={roof:'Roof',wall:'Wall'};
 const other=side=>side==='roof'?'wall':'roof';
 const section=side=>element(side==='roof'?'panelSettings':'wallPanelSettings');
 const field=(side,selector)=>section(side).querySelector(selector);
 const totals=()=>({roof:number(element('panelCount')),wall:number(element('wallCount'))});
 let phase='blank',status='loading',original,proof='',message='',task='';
 const lines=[];
 let pending=null;
 function step(key,value,label){
  phase=key;
  ui(key).dataset.state=value;
  if(label)ui(key).textContent=label;
 }
 function say(s){ui('note').textContent=s;}
 function measurement(label,counts){
  const tr=document.createElement('tr');
  for(const v of [label,counts.roof,counts.wall]){
   const cell=document.createElement('td');cell.textContent=v;tr.append(cell);
  }
  ui('rows').append(tr);ui('results').hidden=false;
  lines.push(label+' · '+counts.roof+' roof / '+counts.wall+' wall panels');
 }
 function summary(){
  return [text(ui('heading')),proof,...lines,...['roof','wall','restore'].map(key=>text(ui(key))),message].filter(Boolean).join('\n');
 }
 function finish(ok,description){
  status='done';
  message=description;
  document.body.classList.remove('busy');
  frame.removeAttribute('tabindex');
  ui('choose').hidden=ui('intro').hidden=true;
  ui('heading').className=ok?'pass':'fail';
  ui('heading').textContent=ok?'Panel checks passed':'Panel check needs review';
  if(!ok)step(phase,'fail');
  say(description);ui('controls').hidden=false;
  ui('report').value=summary();
 }
 function snapshot(){
  const state={};
  for(const side of sides){
   const v=s=>field(side,s).value;
   state[side]={
    profile:v('.catalog-profile'),width:v('.catalog-width'),pan:v('.catalog-pan'),
    finish:v('.catalog-finish'),color:v('input[type=color]'),gauge:v('.catalog-gauge'),
    max:v('.catalog-length'),allowance:v('.catalog-allowance'),visible:field(side,'.check input').checked,
    count:totals()[side],blanks:text(element(side==='roof'?'orderArea':'wallOrderArea')),
    longest:text(element(side==='roof'?'longest':'wallLongest'))
   };
  }
  return state;
 }
 async function painted(){
  // Wall totals run in the next frame. Give the viewer and takeoff two paints.
  await new Promise(done=>frame.contentWindow.requestAnimationFrame(()=>frame.contentWindow.requestAnimationFrame(()=>done())));
  await wait(50);
 }
 function blank(){
  return number(element('count'))===0&&totals().roof===0&&totals().wall===0&&element('autoBuildResult')?.hidden;
 }
 function verifyList(){
  const dialog=element('dialog');
  assert(!dialog.open,'Close any other dialog before testing.');
  element('cutList').click();
  try{
   assert(dialog.open&&element('panelSchedule'),'The combined cut list did not open.');
   const qty=totals(),materials={};
   for(const side of sides){
    const n=number(query('#panelSchedule [data-section="'+side+'"] b'));
    assert(n===qty[side],sideLabel[side]+' count differs from the cut list.');
    const box=query(side==='roof'?'#panelSchedule .cl-roof':'#panelSchedule .cl-walls');
    materials[side]=text(box.querySelector('.cl-spec'));
   }
   assert(number(query('#panelSchedule [data-section="all"] b'))===qty.roof+qty.wall,'Combined cut list total is inconsistent.');
   return materials;
  }finally{
   if(dialog.open&&element('panelSchedule'))element('closeDialog').click();
  }
 }
 async function imported(){
  const start=Date.now();
  while(Date.now()-start<240000){
   const save=text(element('saveStatus'));
   const result=element('autoBuildResult');
   if(/^Scanned exterior/.test(save)&&result&&!result.hidden&&totals().roof>0&&totals().wall>0){
    await painted();return;
   }
   assert(!/Project opened|Automatic draft|Local copy/.test(save),'This run did not produce a new scanned exterior.');
   const detail=text(query('.pi-dialog .pi-status'));
   if(detail){
    say(detail);
    assert(!/could not|cannot|check the outline|^scanned PDF|unavailable|failed to|password|not supported|couldn.t/i.test(detail),'The PDF needs review in the planner. No control changes were made.');
   }
   if(Date.now()-start>5000&&!query('.pi-dialog[open]')&&blank())throw Error('The planner did not complete a PDF import. Check the message in the planner.');
   await wait(300);
  }
  throw Error('The planner did not finish a scanned exterior in four minutes.');
 }
 async function viewer(){
  for(let i=0;i<90;i++){
   const surface=query('#three canvas, #three svg');
   if(!element('three').hidden&&surface&&surface.getBoundingClientRect().width>0)return;
   await wait(150);
  }
  throw Error('The 3D viewer did not open.');
 }
 async function exercise(side){
  const name=sideLabel[side],start=original[side];
  const input=s=>field(side,s);
  const label=s=>text(input(s).selectedOptions[0]);
  const spec=()=>verifyList()[side];
  step(side,'active',name+' controls');
  const checks=[];
  async function probe(title,selector,value,verify){
   task=name+' '+title;
   say('Checking '+task+'…');
   const control=input(selector);
   assert(control&&!control.disabled&&String(value)!==control.value,task+' has no eligible alternative.');
   pending={control,previous:control.value};
   control.value=String(value);
   assert(control.value===String(value),task+' selection is unavailable.');
   control.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
   await painted();
   const now=snapshot();
   // Undo only after a measurable response, so an ignored event cannot undo the import.
   const accepted=verify(now[side]);
   assert(accepted,task+' did not update the expected measurement or cut list. Check the current settings.');
   const isolated=equal(now[other(side)],original[other(side)]);
   if(title==='coverage')measurement(name+' '+now[side].width+'″',totals());
   assert(!element('undo').disabled,'Undo is unavailable after changing '+task+'.');
   pending=null;
   element('undo').click();
   await painted();
   assert(equal(snapshot(),original),task+' did not restore cleanly with Undo.');
   assert(isolated,task+' also changed the other surface.');
   checks.push(title);
  }

  assert(start.profile&&start.visible,name+' profile or visibility is missing from the PDF draft.');
  const widths=Array.from(input('.catalog-width').options,opt=>Number(opt.value));
  const smaller=widths.filter(n=>n>0&&n<Number(start.width));
  assert(smaller.length,name+' has no narrower coverage to compare.');
  await probe('coverage','.catalog-width',Math.max(...smaller),now=>{
   verifyList();
   return now.count>start.count&&now.width!==start.width;
  });
  await probe('finish','.catalog-finish',start.finish==='Charcoal'?'Ivory':'Charcoal',
   now=>now.finish!==start.finish&&spec().includes(now.finish)&&now.count===start.count);
  await probe('gauge','.catalog-gauge',start.gauge==='24 ga'?'26 ga':'24 ga',
   now=>now.gauge!==start.gauge&&spec().includes(now.gauge)&&now.count===start.count);
  await probe('length warning','.catalog-length',1,()=>{
   const warning=element(side==='roof'?'lengthWarning':'wallPanelWarning');
   return !warning.hidden&&text(warning).includes('1 ft');
  });
  await probe('end allowance','.catalog-allowance',2,now=>now.blanks!==start.blanks&&now.count===start.count);
  const pan=Array.from(input('.catalog-pan').options).find(o=>o.value!==start.pan);
  if(pan)await probe('pan style','.catalog-pan',pan.value,now=>now.pan!==start.pan&&spec().includes(label('.catalog-pan')));
  const search=input('input[type=search]'),profiles=input('.catalog-profile'),all=profiles.options.length;
  const alt=Array.from(profiles.options).find(o=>o.value==='easy-lock'&&o.value!==start.profile);
  if(alt){
   search.value=text(alt);
   search.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));
   assert(profiles.options.length<all&&profiles.value===start.profile,name+' profile search changed the installed panel.');
   await probe('profile search','.catalog-profile',alt.value,now=>now.profile===alt.value&&spec().includes(text(alt)));
  }
  input('.catalog-apply').click();
  await painted();await viewer();
  assert(equal(snapshot(),original),name+' 3D view changed the panel settings.');
  lines.push(name+' checks · '+checks.join(', ')+', 3D view and Undo');
  step(side,'pass',name+' · '+(checks.length+1)+' controls checked');
 }

 async function run(){
  status='running';document.body.classList.add('busy');frame.setAttribute('tabindex','-1');
  ui('choose').hidden=ui('intro').hidden=true;
  try{
   step('build','active','Reading blueprint sheets…');
   say('Building from the original PDF…');
   await imported();
   proof=text(query('#autoBuildResult strong'));
   assert(proof.startsWith('Automatic draft')&&number(element('count'))>0,'The planner did not identify an automatic draft.');
   step('build','pass','PDF rebuilt · '+number(element('count'))+' roof planes');
   ui('facts').textContent=proof;
   await viewer();
   original=snapshot();
   const baseline=verifyList();
   measurement(original.roof.width+'″ / '+original.wall.width+'″ start',totals());
   lines.push('Roof · '+baseline.roof,'Walls · '+baseline.wall);
   for(const side of sides)await exercise(side);
   step('restore','active','Comparing final quantities…');
   assert(equal(verifyList(),baseline)&&equal(snapshot(),original),'The final cut list or panel settings changed.');
   const details=element('wallBreakdown');
   if(!details.open){details.open=true;await wait(150);await painted();}
   const first=query('#wallCuts button');
   assert(first,'The wall breakdown did not populate.');
   first.click();
   try{assert(element('dialog').open&&query('#wallCutSheetView .ws-wall'),'The wall cut sheets did not open.');}
   finally{if(element('dialog').open)element('closeDialog').click();details.open=false;}
   measurement('Restored',totals());
   step('restore','pass','Settings restored · cut lists checked');
   finish(true,'Both editors worked independently. The imported settings are back in place.');
  }catch(error){
   let note=error.message||'Review the current test in the planner.';
   if(original){
    try{
     if(pending&&pending.control.value!==pending.previous){
      pending.control.value=pending.previous;
      pending.control.dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
      await painted();
     }
     note+=equal(snapshot(),original)?' Original settings restored.':' Check the current settings before saving.';
    }catch{note+=' The original settings could not be verified.';}
   }
   finish(false,note);
  }
 }
 async function prepare(){
  step('blank','active','Starting live planner…');
  const start=Date.now();
  while(Date.now()-start<90000){
   const picker=query('body > input[type="file"][accept=".pdf,application/pdf"]');
   if(picker&&element('buildFromPdf')&&element('wallCount')&&element('autoBuildResult')&&query('#wallPanelSettings .catalog-profile option')){
    await painted();
    assert(blank(),'This planner was not blank. Start a fresh test tab.');
    status='ready';step('blank','pass','Blank project verified');
    say('Ready. Select the original plans in the file picker.');
    ui('choose').textContent='Choose original PDF';
    ui('choose').disabled=false;
    const begin=()=>{
     if(status!=='ready'||!picker.files?.length)return;
     if(!blank()){finish(false,'The project changed before the file was selected. Start a new test.');return;}
     // Listen before the live Build from PDF handler clears its own input.
     // The planner is the only code that reads the selected document.
     void run();
    };
    picker.addEventListener('change',begin,true);
    ui('choose').onclick=()=>{
     if(status!=='ready')return;
     if(!blank()){finish(false,'This project is no longer blank. Run a new test.');return;}
     say('If the picker does not open, click Build from PDF in the planner.');
     element('buildFromPdf').click();
    };
    return;
   }
   await wait(250);
  }
  throw Error('The live planner did not start. Open another test tab or check the connection.');
 }
 ui('copy').onclick=async()=>{
  const report=ui('report');
  report.hidden=false;
  try{await navigator.clipboard.writeText(report.value);ui('copy').textContent='Copied';}
  catch{report.focus();report.select();ui('copy').textContent='Select and copy';}
 };
 function expand(wide){
  document.body.classList.toggle('wide',wide);
  ui('back').hidden=!wide;
  if(!wide)ui('expand').focus();
 }
 ui('expand').onclick=()=>expand(true);
 ui('back').onclick=()=>expand(false);
 prepare().catch(error=>finish(false,error.message));
})();
