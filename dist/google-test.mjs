import {findRoofOutline} from './footprint-service.mjs';
import {pickFootprint} from './footprint-geometry.mjs';

// Key entry, Google scripts and their map live only in the temporary test frame.
// The planner owns the public-record lookup. The frame cannot supply a polygon.
export function setupGoogleTest({button,position,prepare,describe,tune,accept}){
 const origin=location.origin;
 let dialog=null;
 function launch(){
  if(dialog)return;
  if(location.protocol==='file:'){
   window.open('https://weserfishley1985.github.io/Get-Your-Sheet-Together/?google-test=1','_blank','noopener,noreferrer');
   return;
  }
  if(!prepare())return;
  const frame=document.createElement('iframe');
  frame.title='Google Maps satellite test';
  frame.referrerPolicy='origin';
  const path=location.pathname.endsWith('/dist/index.html')||location.pathname.endsWith('/dist/')?'../maps-test.html':'maps-test.html';
  frame.src=new URL(path+'?model=3',location.href).href;
  dialog=document.createElement('dialog');
  dialog.id='googleMapTest';
  dialog.setAttribute('aria-label','Test Google Maps');
  dialog.append(frame);
  const current=dialog;
  let request=null,preview=null,serial=0;
  function cancel(){
   request?.abort();
   request=null;
   preview=null;
  }
  function close(){
   if(dialog!==current)return;
   cancel();
   window.removeEventListener('message',receive);
   window.removeEventListener('pagehide',close);
   current.close();
   current.remove();
   dialog=null;
   if(new URL(location.href).searchParams.get('google-test')==='1'){
    const url=new URL(location.href);
    url.searchParams.delete('google-test');
    history.replaceState(history.state,'',url);
   }
  }
  function send(action,data){
   if(current===dialog)frame.contentWindow.postMessage({channel:'sheet-maps-test',action,...data},origin);
  }
  function point(value){
   if(!Number.isFinite(value?.lat)||!Number.isFinite(value?.lng)||Math.abs(value.lat)>85||Math.abs(value.lng)>180)return null;
   return {lat:value.lat,lng:value.lng};
  }
  // Each displayed choice has its own token, including when switching back.
  // The frame can ask for the alternative, never submit points or decisions.
  function show(id,info,alternative,address){
   const {hit,source}=info,previewId=++serial;
   const credit=source.credit+(info.detailCredit||'');
   preview={id,previewId,info,alternative,address};
   send('preview',{id,previewId,points:hit.points,sections:hit.sections?.map(s=>s.points)||[],
    variant:hit.originalPoints?'Original':alternative?.hit.tuned?'Adjusted':alternative?.hit.sections?.length?'With sections':'Aligned',
    canSwitch:Boolean(alternative),area:info.area,inside:hit.inside,button:info.button,
    lines:info.lines,canBuild:Boolean(info.draft),estimate:info.draft?info.estimate:'',
    advice:info.advice,credit,info:source.info});
  }
  function matches({id,previewId}){
   return preview&&preview.id===id&&preview.previewId===previewId;
  }
  async function lookup({point:raw,id,place}){
   cancel();
   const click=point(raw);
   if(!click||!Number.isSafeInteger(id))return;
   const controller=new AbortController();
   request=controller;
   const progress=message=>{if(!controller.signal.aborted)send('notice',{message,id});};
   try{
    const {hit,source,reason}=await findRoofOutline(click,pickFootprint,{signal:controller.signal,progress});
    if(controller.signal.aborted)return;
    if(!hit){
     progress(reason==='unavailable'?'Building services unavailable. Try again or end the test.':reason==='ambiguous'?'Two nearby buildings. Click the center of the roof you want.':'No clear footprint. Click closer to the center of the roof.');
     return;
    }
    const info=describe(hit,source,click);
    const original=hit.originalPoints
     ?describe({...hit,...hit.originalPick,points:hit.originalPoints,originalPoints:null,sections:[],alignment:null,detailSource:null},source,click):null;
    const address=point(place?.point)&&typeof place.address==='string'?{point:point(place.point),address:place.address.slice(0,300)}:null;
    if(info.error){
     if(original&&!original.error)show(id,original,null,address);
     else progress(info.error);
    }else show(id,info,original?.error?null:original,address);
   }catch{
    progress('The building data could not be read. Try another roof.');
   }finally{if(request===controller)request=null;}
  }
  function receive(event){
   if(current!==dialog||event.source!==frame.contentWindow||event.origin!==origin||event.data?.channel!=='sheet-maps-test')return;
   const data=event.data;
   switch(data.action){
    case 'ready':cancel();send('init',{position:position()});break;
    case 'lookup':void lookup(data);break;
    case 'switch':{
     if(!matches(data)||!preview.alternative)return;
     const {id,info,alternative,address}=preview;
     show(id,alternative,info,address);
     break;
    }
    case 'fineTune':{
     if(!matches(data)||!tune)return;
     const original=preview;
     tune(original.info,describe,adjusted=>{
      if(preview!==original||dialog!==current)return;
      const mapped=original.info.hit.originalPoints?original.alternative:original.info;
      show(original.id,adjusted,mapped,original.address);
     });
     break;
    }
    case 'build3D':
    case 'accept':{
     if(!matches(data))return;
     const {info,address}=preview;
     const build=data.action==='build3D';
     if(build&&!info.draft)return;
     close();
     accept(info,address,build);
     break;
    }
    case 'close':close();break;
    case 'cancel':cancel();break;
   }
  }
  current.addEventListener('cancel',e=>{e.preventDefault();close()});
  current.addEventListener('close',close);
  window.addEventListener('pagehide',close);
  window.addEventListener('message',receive);
  document.body.append(current);
  current.showModal();
 }
 button.hidden=false;
 button.onclick=launch;
 if(location.protocol==='file:')button.textContent='Test Google Maps online ↗';
 else if(new URL(location.href).searchParams.get('google-test')==='1')launch();
}

