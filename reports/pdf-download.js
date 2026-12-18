let pdfRunning=false;
async function downloadProjectPDF(input,mode,includePlans){
 if(pdfRunning)return;
 const el=id=>document.getElementById(id);
 pdfRunning=true;
 const box=document.createElement('dialog');
 box.id='pdfProgress';
 box.setAttribute('aria-labelledby','pdfState');
 box.innerHTML='<h2 id="pdfState">Creating PDF</h2><p role="status" id="pdfMessage"></p><div class="pdf-buttons"><a hidden id="pdfAgain">Save PDF again</a><button hidden id="pdfShareFile">Share PDF</button><button id="pdfClose" type="button" disabled>Close</button></div>';
 document.body.append(box);
 let objectURL;
 const close=el('pdfClose'),again=el('pdfAgain'),send=el('pdfShareFile');
 const update=text=>el('pdfMessage').textContent=text;
 box.onkeydown=e=>e.stopPropagation();
 // The close event fires on a later frame. Clear the IDs before a second export can start.
 const dismiss=()=>{box.close();box.remove();};
 close.onclick=dismiss;
 box.oncancel=e=>{e.preventDefault();if(!pdfRunning)dismiss()};
 box.onclose=()=>{box.remove();if(objectURL)setTimeout(()=>URL.revokeObjectURL(objectURL),60000);};
 box.showModal();
 try{
  const {bytes,n,editable}=await buildProjectFile(input,mode,includePlans,update);
  const {REPORT_APP}=use('report');
  const name=(input.state.quote.projectName||REPORT_APP).replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim().slice(0,90)||REPORT_APP;
  const suffix={cuts:'Panel Cut List',quote:'Quote',views:'Model Views',panels:'Panel Layout',material:'Material List',full:'Complete Project'}[mode]||'Report';
  const fileName=name+' - '+suffix+'.pdf';
  const file=new File([bytes],fileName,{type:'application/pdf'});
  objectURL=URL.createObjectURL(file);
  again.href=objectURL;again.download=fileName;again.hidden=false;
  el('pdfState').textContent='PDF ready';
  const size=file.size<104858?Math.ceil(file.size/1024)+' KB':(file.size/1048576).toFixed(1)+' MB';
  const modelMessage=mode!=='full'?'':editable?' Reopen this PDF in '+REPORT_APP+' to edit the model.':' The editable model could not be attached. Use Save project to keep an editable copy.';
  update(n+(n===1?' page':' pages')+'  /  '+size+'. Check your downloads for '+fileName+'.'+(includePlans?' The original blueprint sheets are included.':'')+modelMessage);
  again.click();
  if(navigator.share&&navigator.canShare?.({files:[file]})){
   send.hidden=false;send.onclick=async()=>{
    try{await navigator.share({files:[file],title:name})}catch(err){if(err.name!=='AbortError')update('Use Save PDF again and attach the file to your message.');}
   };
  }
 }catch(e){
  el('pdfState').textContent='Could not create PDF';
  update(e?.message?.startsWith('Add roof')?e.message:'Check the internet connection and try again in a current browser. Your edits are still here.');
  console.error('Project PDF export failed',e?.name,String(e?.message||'').split('#')[0].slice(0,160));
 }finally{
  pdfRunning=false;close.disabled=false;close.focus();
 }
}
