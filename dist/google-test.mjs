import {findFootprint} from './footprint-service.mjs';
import {pickFootprint} from './footprint-geometry.mjs';

// Key entry, Google scripts and their map live only in the temporary test frame.
// The planner owns the public-record lookup. The frame cannot supply a polygon.
export function setupGoogleTest({button,position,prepare,describe,accept}){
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
  frame.src=new URL(location.pathname.endsWith('/dist/index.html')||location.pathname.endsWith('/dist/')?'../maps-test.html':'maps-test.html',location.href).href;
  dialog=document.createElement('dialog');
  dialog.id='googleMapTest';
  dialog.setAttribute('aria-label','Test Google Maps');
  dialog.append(frame);
  const current=dialog;
  let request=null,preview=null;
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
  async function lookup({point:raw,id,place}){
   cancel();
   const click=point(raw);
   if(!click||!Number.isSafeInteger(id))return;
   const controller=new AbortController();
   request=controller;
   const progress=message=>{if(!controller.signal.aborted)send('notice',{message,id});};
   try{
    const {hit,source,reason}=await findFootprint(click,pickFootprint,{signal:controller.signal,progress});
    if(controller.signal.aborted)return;
    if(!hit){
     progress(reason==='unavailable'?'Building services unavailable. Try again or end the test.':'No clear footprint. Click closer to the center of a different roof.');
     return;
    }
    const info=describe(hit,source,click);
    if(info.error){progress(info.error);return;}
    const address=point(place?.point)&&typeof place.address==='string'?{point:point(place.point),address:place.address.slice(0,300)}:null;
    preview={id,info,address};
    send('preview',{id,points:hit.points,area:info.area,inside:hit.inside,button:info.button,advice:info.advice,credit:source.credit,info:source.info});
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
    case 'accept':{
     if(!preview||preview.id!==data.id)return;
     const {info,address}=preview;
     close();
     accept(info,address);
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

