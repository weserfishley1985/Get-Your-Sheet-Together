// This document is hosted separately to keep authentication out of the planner.
// Only location, status and preview messages cross the frame boundary.
const byId=id=>document.getElementById(id);
const origin=location.origin;
const send=(action,data={})=>parent.postMessage({channel:'sheet-maps-test',action,...data},origin);
const status=message=>{byId('hint').textContent=message;};
let initial,provider,search,loading,failed=false,id=0,place=null,previewId=null;
const polygons=[];

function clearShapes(){
 for(const shape of polygons)shape.setMap(null);
 polygons.length=0;
}
function clearPreview(){
 clearShapes();
 previewId=null;
 byId('match').hidden=true;
 byId('build3D').hidden=true;
 byId('accept').disabled=false;
 byId('variant').disabled=false;
}
function resetSelection(){
 ++id;
 clearPreview();
 send('cancel');
}
function shutdown(){
 clearTimeout(loading);
 search?.abort();
 byId('key').value='';
 send('close');
}
function fail(message){
 if(failed)return;
 failed=true;
 clearTimeout(loading);
 search?.abort();
 resetSelection();
 byId('session').hidden=true;
 byId('setup').hidden=false;
 byId('connect').hidden=true;
 byId('problem').hidden=false;
 byId('problem').textContent=message;
 byId('again').hidden=false;
}
function choose(event){
 if(failed||!event.latLng)return;
 search?.abort();
 search=null;
 byId('matches').hidden=true;
 resetSelection();
 const point=event.latLng.toJSON();
 if(provider.getZoom()<18){
  provider.setCenter(point);
  provider.setZoom(19);
  status('Zoomed in. Click inside the roof.');
  return;
 }
 status('Looking up public building records…');
 send('lookup',{point,id,place});
}
function draw(data){
 if(!Number.isSafeInteger(data.previewId)||data.previewId<=previewId)return;
 const first=previewId===null,enhanced=data.sections.length>0;
 clearShapes();
 previewId=data.previewId;
 byId('area').textContent=data.area;
 byId('advice').textContent=data.advice;
 byId('estimate').textContent=data.estimate||'';
 byId('estimate').hidden=!data.estimate;
 byId('build3D').hidden=!data.canBuild;
 byId('build3D').disabled=false;
 byId('source').textContent=data.credit;
 byId('source').href=data.info;
 const variant=byId('variant');
 variant.hidden=!data.canSwitch;
 variant.textContent=data.variant||(enhanced?'Original':'With sections');
 variant.disabled=false;
 byId('accept').disabled=false;
 byId('accept').textContent=data.button;
 byId('match').hidden=false;
 polygons.push(new google.maps.Polygon({map:provider,paths:data.points,clickable:false,editable:false,
  strokeColor:'#ffe57d',strokeWeight:4,fillColor:'#ffe57d',fillOpacity:0.16}));
 for(const points of data.sections){
  polygons.push(new google.maps.Polygon({map:provider,paths:points,clickable:false,editable:false,
   strokeColor:'#5cd8f4',strokeWeight:2,fillColor:'#5cd8f4',fillOpacity:0.5,zIndex:1}));
 }
 for(const line of data.lines||[]){
  polygons.push(new google.maps.Polyline({map:provider,path:line.points,clickable:false,editable:false,
   strokeColor:line.color,strokeWeight:line.kind==='Eave'||line.kind==='Rake'?4:3,zIndex:2}));
 }
 if(first){
  const bounds=new google.maps.LatLngBounds();
  for(const p of data.points)bounds.extend(p);
  provider.fitBounds(bounds,40);
 }
 status(!data.inside?'Nearby building. Check carefully before using this outline.':
  data.lines?.length?'Gold ridges · Blue hips · Pink valleys · Green eaves · Purple rakes':
  enhanced?'Cyan marks possible roof sections. Check the edges and verify dimensions.':
  'Check the highlighted footprint. Verify roof edges and measurements separately.');
}
window.addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==origin||event.data?.channel!=='sheet-maps-test')return;
 const data=event.data;
 if(data.action==='init'&&!initial){
  initial=data.position;
  byId('go').disabled=false;
  return;
 }
 if(data.id!==id||!provider||failed)return;
 if(data.action==='notice')status(data.message);
 if(data.action==='preview')draw(data);
});
byId('cancel').onclick=byId('exit').onclick=shutdown;
byId('again').onclick=()=>location.reload();
byId('retry').onclick=()=>{resetSelection();status('Click inside another roof.');};
function choosePreview(action){
 if(previewId===null||byId('accept').disabled)return;
 if(action==='build3D'&&byId('build3D').hidden)return;
 byId('accept').disabled=byId('variant').disabled=byId('build3D').disabled=true;
 send(action,{id,previewId});
}
byId('fineTune').onclick=()=>{
 if(previewId!==null&&!byId('accept').disabled)send('fineTune',{id,previewId});
};
byId('variant').onclick=()=>choosePreview('switch');
byId('accept').onclick=()=>choosePreview('accept');
byId('build3D').onclick=()=>choosePreview('build3D');
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!byId('match').hidden){
  event.preventDefault();
  byId('retry').click();
 }
});
byId('go').disabled=true;
if(window===parent){
 byId('connect').hidden=true;
 byId('cancel').textContent='Planner';
 byId('cancel').onclick=()=>location.assign('./?google-test=1');
 if(location.hash==='#policy')byId('policy').open=true;
}else{
 send('ready');
}
byId('connect').onsubmit=event=>{
 event.preventDefault();
 if(!initial||loading||failed)return;
 const key=byId('key').value.trim();
 byId('key').value='';
 if(!/^[A-Za-z0-9_-]{20,256}$/.test(key)){
  byId('problem').textContent='Paste only the demo key shown by Google.';
  byId('problem').hidden=false;
  byId('key').focus();
  return;
 }
 byId('problem').hidden=true;
 byId('go').disabled=true;
 byId('go').textContent='Connecting to Google Maps…';
 window.gm_authFailure=()=>fail('Google could not authorize this map. Check your demo key, its website permissions and the daily limit.');
 window.startSatellite=()=>{
  if(failed)return;
  try{
   byId('setup').hidden=true;
   byId('session').hidden=false;
   provider=new google.maps.Map(byId('map'),{
    center:initial.center,zoom:initial.zoom,minZoom:3,maxZoom:21,tilt:0,heading:0,
    mapTypeId:'satellite',mapTypeControl:false,streetViewControl:false,fullscreenControl:false,
    rotateControl:false,clickableIcons:false,gestureHandling:'greedy',zoomControl:true,
    disableDoubleClickZoom:true
   });
   provider.addListener('click',choose);
   google.maps.event.addListenerOnce(provider,'idle',()=>{
    clearTimeout(loading);
    if(!failed&&!id)status('Find an address or click inside a roof. Outlines come from public building records.');
   });
  }catch{fail('The satellite map could not start. Check the connection and try again.');}
 };
 const script=document.createElement('script');
 const url=new URL('https://maps.googleapis.com/maps/api/js');
 url.search=new URLSearchParams({key,callback:'startSatellite',loading:'async',v:'quarterly'});
 script.async=true;
 script.referrerPolicy='strict-origin';
 script.onerror=()=>fail('Google Maps did not load. Check the network or browser content settings.');
 script.onload=()=>script.remove();
 loading=setTimeout(()=>fail('Google Maps took too long to start. Check your connection, key and daily limit.'),20000);
 script.src=url.href;
 document.head.append(script);
};

function locate(result){
 resetSelection();
 const {x:lng,y:lat}=result.location;
 place={point:{lat,lng},address:result.address};
 byId('address').value=result.address;
 byId('matches').hidden=true;
 provider.setCenter(place.point);
 provider.setZoom(19);
 status('Click inside the roof to look up a public footprint.');
}
byId('locate').onsubmit=async event=>{
 event.preventDefault();
 const query=byId('address').value.trim();
 if(!query||failed||!provider)return;
 search?.abort();
 const request=new AbortController();
 search=request;
 resetSelection();
 const list=byId('matches');
 list.replaceChildren();
 list.hidden=true;
 status('Searching with Esri…');
 const timer=setTimeout(()=>request.abort(),12000);
 try{
  const url=new URL('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates');
  url.search=new URLSearchParams({SingleLine:query,f:'json',maxLocations:'5',forStorage:'false'});
  const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:request.signal});
  if(!res.ok)throw Error();
  const json=await res.json();
  if(request.signal.aborted||failed)return;
  const choices=json.candidates.filter(c=>typeof c.address==='string'&&Number.isFinite(c.location?.x)&&Number.isFinite(c.location?.y)).slice(0,5);
  if(!choices.length)return status('No address found. Try a city and state or pan to the property.');
  if(choices.length===1)return locate(choices[0]);
  status('Choose the matching location.');
  for(const c of choices){
   const button=document.createElement('button');
   button.textContent=c.address;
   button.onclick=()=>locate(c);
   list.append(button);
  }
  list.hidden=false;
 }catch{
  if(search===request&&!failed)status('Address search is unavailable. Pan and zoom to the property.');
 }finally{clearTimeout(timer);}
};

