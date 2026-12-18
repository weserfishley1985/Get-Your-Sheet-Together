// This code runs inside the standalone bundle's private scope, after Web Crypto is available.
const el = id => document.getElementById(id);
const sharedURL = new URL(location.href);
sharedURL.search = '';
const keyString = sharedURL.hash.slice(1);
if (!/^[0-9a-f]{64}$/.test(keyString)) throw Error('incomplete');
const rawKey = Uint8Array.from(keyString.match(/../g), hex => parseInt(hex,16));
const shareID = [...new Uint8Array(await crypto.subtle.digest('SHA-256',rawKey))].slice(0,12)
  .map(n=>n.toString(16).padStart(2,'0')).join('');
const key = await crypto.subtle.importKey('raw',rawKey,'AES-GCM',false,['decrypt']);
async function asset(path, limit) {
  const r=await fetch(path,{cache:path.endsWith('/project.bin')?'no-cache':'default',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(45000)});
  if (!r.ok || Number(r.headers.get('content-length'))>limit) throw Error('unavailable');
  const bytes=new Uint8Array(await r.arrayBuffer());
  if (!bytes.length||bytes.length>limit) throw Error('invalid');
  return bytes;
}
async function readShared(part) {
  const data=await asset('files/'+shareID+'/'+part+'.bin',part==='project'? 5*1024*1024 : 64*1024*1024+28);
  const additionalData=new TextEncoder().encode('roof-planner-v1/'+part);
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData},key,data.subarray(12)));
}
let readerPromise;
async function sharedReader() {
  if(!readerPromise) readerPromise=(async()=>{
    const unpack=async file=>{
      const bytes=await asset(file,4*1024*1024);
      const js=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
    };
    const [src,worker]=await Promise.all([unpack('reader.bin'),unpack('worker.bin')]);
    const pdf=await import(src);
    pdf.GlobalWorkerOptions.workerSrc=worker;
    return pdf;
  })().catch(e=>{readerPromise=undefined;throw e});
  return readerPromise;
}
const sharedProject = JSON.parse(new TextDecoder().decode(await readShared('project')));
const validated=use('project').parseProject(sharedProject);
const title=validated.quote.projectName || 'Roof project';
document.title=title+' | Get Your Sheet Together';
el('shareName').textContent=title;
let pdfBytes;
async function getPlanBytes(){return pdfBytes || (pdfBytes=await readShared('plans'));}
function reportSheetsFor(snapshot){
  return sharedProject.building?.parts?.some(part=>snapshot.building?.parts?.some(p=>p.id===part.id))?getPlanBytes:null;
}
function refreshShareContext(state){
  const onOriginal=Boolean(reportSheetsFor(state));
  const name=state.quote.projectName||'Roof project';
  if(el('shareName').textContent!==name)el('shareName').textContent=name;
  document.title=name+' | Get Your Sheet Together';
  el('shareSheets').hidden=el('shareCopy').hidden=!onOriginal;
  el('quickPDF').title=onOriginal?'Save the model, cut lists and original blueprints':'Save the current model and cut lists';
  el('pdfHelp').textContent='Full project PDFs include an editable model and cut lists.'+(onOriginal?' The original blueprints are included.':'');
}
setupSheets({
  getReader:sharedReader,
  getBytes:getPlanBytes,
  fileName:title.replace(/[^a-zA-Z0-9 _-]/g,'').toUpperCase()+'.pdf',title:'Original blueprints'
});
el('shareRetry').hidden=true;
document.body.classList.remove('shareLocked');
use('app');
el('shareGate').hidden=true;
function notify(text){
  const status=el('toast');
  status.textContent=text;status.style.display='block';
  setTimeout(()=>{if(status.textContent===text)status.style.display='none'},4200);
}
el('shareCopy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(sharedURL.href);
    notify('Original link copied. Anyone with the link can open the project and download the PDF. Local edits stay here.');
  }catch{
    const box=el('shareLinkBox'), field=box.querySelector('input');
    field.value=sharedURL.href;
    box.querySelector('button').onclick=()=>{box.close();field.value=''};
    box.showModal();field.focus();field.select();
  }
};
el('shareCuts').onclick=()=>el('cutList').click();
el('shareSave').onclick=()=>el('save').click();
el('shareMode').onclick=()=>{
  const overview=document.body.classList.toggle('overview');
  const button=el('shareMode');
  button.textContent=overview?'Full planner':'3D overview';
  button.setAttribute('aria-expanded',String(!overview));
  if (overview || el('threeView').classList.contains('active')) el('threeView').click();
  window.dispatchEvent(new Event('resize'));
  window.scrollTo(0,0);
  if(!overview)notify('Edits stay in this tab. Use Save project to keep your own copy.');
};
function refreshMetrics() {
  for (const node of document.querySelectorAll('[data-metric]')) node.textContent=el(node.dataset.metric).textContent;
  const w=el('lengthWarning');
  const roofWarning=w.hidden?'':w.textContent.split(' maximum.')[0].replace('your ','')+' limit';
  el('shareWarning').textContent=[roofWarning,el('shareWallQty').dataset.warning].filter(Boolean).join(' · ')||'Planning estimate';
}
const observer=new MutationObserver(refreshMetrics);
for(const id of ['slopeArea','longest','panelCount','count','lengthWarning'])observer.observe(el(id),{childList:true,attributes:true,subtree:true,characterData:true});
refreshMetrics();
if (innerWidth<700)el('threeHint').textContent='Drag to rotate · use + and − to zoom';
