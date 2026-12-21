import {edgeEstimates} from './roof-alignment.mjs';
import {FT,project,unproject} from './geometry.mjs';
import {createAerialTiles} from './aerial-tiles.mjs';
import {adjustOutline,outlineEdges} from './outline-adjust.mjs';

const controls=`
<div class="ot-title"><h2 id="otTitle">Fine-tune roof</h2><select id="otBase" aria-label="Compare aerial sources"><option value="base">Esri imagery</option></select><button id="otCancel" aria-label="Close without applying">✕</button></div>
<div class="ot-work">
 <div class="ot-picture">
  <div id="otMap" aria-label="Editable roof outline on Esri aerial imagery"></div>
  <div class="ot-legend"><span>● Outline</span><span>━ Ridge</span><span>━ Hip</span><span>━ Valley</span><span>━ Eave</span><span>━ Rake</span>
  <label><input type="checkbox" id="otBefore"> Original</label><label><input type="checkbox" id="otLines" checked> Roof lines</label></div>
 </div>
 <div class="ot-fields">
  <div class="ot-tabs"><button id="otAll">Outline</button><button id="otOne">Edge</button><button id="otRoof">Roof</button></div>
  <div id="otWhole">
   <p>Drag the center to move the roof. Drag a corner to move its two edges, or select an edge for more options.</p>
   <label class="ot-check"><input id="otFree" type="checkbox"> Move one corner freely</label>
   <div class="ot-trio"><label>Step (in)<input type="number" id="otStep" min=".1" max="240" value="6" step="any"></label>
    <div class="ot-arrows"><button id="otWest" aria-label="Move west">←</button><button id="otNorth" aria-label="Move north">↑</button><button id="otSouth" aria-label="Move south">↓</button><button id="otEast" aria-label="Move east">→</button></div>
   </div>
   <div class="ot-pair"><button id="otShrink">Inset all edges</button><button id="otGrow">Extend all edges</button></div>
   <div class="ot-pair"><label>Clockwise (°)<input id="otAngle" type="number" value="1" step=".5"></label><button id="otRotate">Rotate</button></div>
   <p>Use negative degrees to turn left. Inset and extend change each edge by one step.</p>
  </div>
  <div id="otPart" hidden>
   <label>Selected edge<select id="otEdge"></select></label>
   <div id="otHint" hidden></div>
   <p>Drag the blue handle or move this edge in inches. The numbers show the start and end corners.</p>
   <div class="ot-trio"><label>Step (in)<input type="number" id="otBy" value="6" step="any"></label><button id="otIn">In</button><button id="otOut">Out</button></div>
   <div class="ot-pair"><label>Measured (ft)<input id="otLength" type="number" step="any"></label><button id="otScale">Scale whole roof</button></div>
   <details id="otBump"><summary>Add projection or recess</summary>
    <p>Measure from the first corner. Use a negative depth for a recess.</p>
    <div class="ot-trio"><label>Start (ft)<input id="otStart" type="number" step="any"></label><label>Width (ft)<input id="otWidth" type="number" step="any"></label><label>Depth (ft)<input id="otDepth" type="number" value="2" step="any"></label></div>
    <button id="otAdd">Add section</button>
   </details>
   <div class="ot-pair"><button id="otSplit">Insert corner</button><button id="otRemove">Remove start corner</button></div>
  </div>
  <div id="otForm" hidden>
   <p>Compare roof shapes and check the ridge direction. All planes use one pitch and eave height.</p>
   <label>Roof shape<select id="otShape"><option value="auto">Automatic</option><option value="hip">Hip</option><option value="gable-long">Gable · ridge along length</option><option value="gable-short">Gable · ridge across length</option><option value="flat">Flat</option></select></label>
   <div class="ot-pair"><label>Rise per 12<input id="otPitch" type="number" step="any" min="0" max="24" placeholder="Auto"></label><label>Eaves (ft)<input id="otEave" type="number" step="any" min=".1" max="200" placeholder="Auto"></label></div>
   <p>Leave a value blank for the estimate. Choose a shape that fits this outline.</p>
   <button id="otAuto">Restore automatic roof</button>
  </div>
  <div id="otSummary" aria-live="polite"></div>
 </div>
</div>
<div id="otWarn" role="alert"></div>
<div class="ot-foot"><button id="otUndo">Undo edit</button><button id="otReset">Reset</button><button id="otFit">Fit</button><button id="otApply" class="primary">Apply preview</button></div>`;

// Display only the independent rasters already in the pending lookup.
// Keep both on the same geographic extent used for the measurements.
function surveyLayers(map,evidence,select,eave){
 if(!evidence?.origin||!evidence.span)return;
 const {span,origin,heightGrid,photo,imagery}=evidence;
 const h=span/2;
 const bounds=[unproject({x:-h,y:-h},origin),unproject({x:h,y:h},origin)];
 const survey=imagery==='osip'?'OSIP 2024':'USGS NAIP';
 if(photo)select.add(new Option(survey,'photo'));
 if(heightGrid)select.add(new Option('Lidar heights','height'));
 let overlay=null;
 select.onchange=()=>{
  overlay?.remove();overlay=null;
  if(select.value==='base')return;
  const heights=select.value==='height',grid=heights?heightGrid:photo;
  const canvas=document.createElement('canvas');
  canvas.width=grid.width;canvas.height=grid.height;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(grid.width,grid.height);
  if(!heights)image.data.set(grid.data);
  else{
   // Limit the color range to ignore spikes from tall trees.
   const values=Array.from(grid.data).filter(z=>Number.isFinite(z)&&z>5&&z<100).sort((a,b)=>a-b);
   const ceiling=Math.max(15,Math.min((eave||16)*1.9,values[Math.floor(values.length*.85)]||20));
   for(let j=0;j<grid.data.length;j++){
    const z=grid.data[j];
    if(!Number.isFinite(z))continue;
    const u=Math.max(0,Math.min(1,(z-4)/(ceiling-4)));
    image.data.set([18+196*u*u,37+192*u,55+165*u,255],4*j);
   }
  }
  ctx.putImageData(image,0,0);
  overlay=L.imageOverlay(canvas.toDataURL(),bounds,{pane:'tilePane',zIndex:400,
   attribution:heights?'DOGAMI lidar · lighter = higher, including trees':survey,interactive:false}).addTo(map);
 };
}

export function tuneRoof(info,describe,apply){
 if(document.getElementById('outlineTuner'))return;
 const dialog=document.createElement('dialog');
 dialog.id='outlineTuner';dialog.setAttribute('aria-labelledby','otTitle');dialog.innerHTML=controls;
 document.body.append(dialog);dialog.showModal();
 const el=id=>dialog.querySelector('#ot'+id),warn=message=>{el('Warn').textContent=message;};
 const map=L.map(el('Map'),{minZoom:3,maxZoom:23,zoomSnap:.25,doubleClickZoom:false,keyboard:true});
 createAerialTiles(L,{maxNativeZoom:21,maxZoom:23,crossOrigin:true,attribution:'Imagery © Esri, Vantor, Earthstar Geographics, GIS User Community'}).addTo(map);
 surveyLayers(map,info.hit.evidence,el('Base'),info.draft?.wallHeight);
 const layer=L.layerGroup().addTo(map),stack=[];
 let mode='All',edge=0,current=info;
 const before=info.hit.originalPoints||info.hit.points;
 const points=()=>current.hit.points;
 const fit=()=>map.fitBounds(L.latLngBounds(points()),{padding:[38,38],maxZoom:22,animate:false});
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 dialog.addEventListener('close',()=>{resize.disconnect();map.remove();dialog.remove();},{once:true});
 const resize=new ResizeObserver(()=>map.invalidateSize({animate:false}));resize.observe(el('Map'));
 el('Cancel').onclick=()=>dialog.close();
 el('Fit').onclick=fit;
 const number=(key,min,max)=>{
  const n=el(key).valueAsNumber;
  if(!Number.isFinite(n)||n<min||n>max)throw Error('Enter a value between '+min+' and '+max+'.');
  return n;
 };
 const safe=fn=>()=>{warn('');try{fn();}catch(e){warn(e.message);}};
 function update(next,tuning=current.hit.tuning||{},newIndex=edge){
  const hit={...current.hit,points:next,originalPoints:before,sections:[],tuned:true,tuning};
  const candidate=describe(hit,info.source,info.click);
  if(candidate.error)throw Error(candidate.error);
  if(!candidate.draft&&(tuning.shape&&tuning.shape!=='auto'||tuning.pitch!=null||tuning.eave!=null)){
   throw Error('That roof setting does not fit this outline. Try another shape or restore Automatic.');
  }
  stack.push({current,edge});
  if(stack.length>50)stack.shift();
  current=candidate;edge=Math.min(next.length-1,newIndex);render();
  if(!map.getBounds().pad(-.06).contains(L.latLngBounds(next)))fit();
 }
 function change(op,newIndex=edge){update(adjustOutline(points(),{edge,...op}),current.hit.tuning,newIndex);}
 function roofOptions(){
  const shape=el('Shape').value,tuning={shape};
  if(shape==='flat')tuning.pitch=0;
  else if(el('Pitch').value!=='')tuning.pitch=number('Pitch',.01,24);
  if(el('Eave').value!=='')tuning.eave=number('Eave',.1,200);
  return tuning;
 }
 function syncRoof(){
  const t=current.hit.tuning||{};
  el('Shape').value=t.shape||'auto';
  el('Pitch').value=t.shape==='flat'?'':t.pitch??'';
  el('Pitch').disabled=t.shape==='flat';
  el('Eave').value=t.eave??'';
 }
 function marker(at,title,style,text,operation,select){
  const m=L.marker(at,{title,draggable:true,autoPan:false,icon:L.divIcon({className:'ot-handle '+style,html:'<span>'+text+'</span>',iconSize:[32,32]})}).addTo(layer);
  m.on('click',select);
  m.on('dragend',()=>{
   const {lat,lng}=m.getLatLng().wrap();
   warn('');
   try{change(operation({lat,lng}));}
   catch(e){warn(e.message);render();}
  });
 }
 function draw(){
  layer.clearLayers();
  const ps=points(),edges=outlineEdges(ps);
  const line=(path,color,extra={})=>L.polyline(path,{interactive:false,weight:3,color,...extra}).addTo(layer);
  if(el('Before').checked)line([...before,before[0]],'#ffffff',{dashArray:'4 5',weight:2.5});
  L.polygon(ps,{color:'#ffe074',fillOpacity:.08,interactive:false,weight:3}).addTo(layer);
  if(el('Lines').checked)for(const item of current.lines)line(item.points,item.color,{weight:3});
  edges.forEach(({mid},i)=>{
   const active=mode==='One'&&edge===i;
   const choose=()=>{edge=i;tab('One');};
   const pair=[ps[i],ps[(i+1)%ps.length]];
   line(pair,active?'#46ebff':'#ffe074',{interactive:true,weight:16,opacity:.01,bubblingMouseEvents:false}).on('click',choose);
   if(active){
    line(pair,'#46ebff',{weight:5});
    marker(mid,'Drag edge '+(i+1),'ot-slide','◆',to=>({type:'edge',edge:i,to}),choose);
   }
  });
  ps.forEach((p,i)=>{
   if(mode==='Roof'||(ps.length>60&&mode==='All'))return;
   if(mode==='One'&&i!==edge&&i!==(edge+1)%ps.length)return;
   const choose=()=>{edge=i;tab('One');};
   marker(p,'Corner '+(i+1),mode==='One'?'ot-end':'ot-dot',mode==='One'?String(i+1):'',
    to=>({type:'corner',edge:i,to,free:el('Free').checked}),choose);
  });
  if(mode==='All'){
   const c=L.latLngBounds(ps).getCenter();
   marker(c,'Move whole outline','ot-shift','✥',to=>{
    const q=project(to,c);
    return {type:'move',east:q.x/FT,north:q.y/FT};
   },()=>{});
  }
 }
 function render(){
  const edges=outlineEdges(points());
  el('Edge').replaceChildren(...edges.map((s,i)=>new Option('Edge '+(i+1)+' → '+((i+1)%edges.length+1)+'  ·  '+(s.length/FT).toFixed(2)+' ft',String(i))));
  el('Edge').value=String(edge);
  const hint=el('Hint');
  hint.replaceChildren();
  const evidence=current.hit.evidence;
  const offsets=mode==='One'&&evidence?edgeEstimates(points(),edge,evidence):[];
  hint.hidden=!offsets.length;
  if(offsets.length){
   const values=offsets.map(o=>o.feet);
   const disagree=values.length>1&&Math.abs(values[0]-values[1])>1.5;
   const note=document.createElement('p');
   note.textContent=disagree?'Surveys disagree. Check this edge on site.':offsets.some(o=>o.visual)?
    'Possible edge in the photo. Check for shadows before applying.':'Estimated moves from nearby survey samples';
   hint.append(note);
   for(const o of offsets){
    const button=document.createElement('button');
    button.textContent=o.source+' · '+(o.feet>0?'Out ':'In ')+Math.abs(Math.round(o.feet*12))+' in';
    button.onclick=safe(()=>change({type:'edge',feet:Math.round(o.feet*12)/12}));
    hint.append(button);
   }
  }
  const len=edges[edge].length/FT;
  el('Length').value=len.toFixed(2);
  el('Start').value=el('Width').value=(len/3).toFixed(2);
  el('Remove').disabled=points().length<=3;
  el('Undo').disabled=!stack.length;
  el('Summary').textContent=current.area+' · '+(current.estimate||'Guide only. Adjust corners to restore automatic 3D or trace the planes manually.');
  el('Apply').textContent=current.draft?'Apply preview':'Apply guide';
  syncRoof();draw();
 }
 function tab(next){
  mode=next;
  for(const [id,box] of [['All','Whole'],['One','Part'],['Roof','Form']]){
   el(id).setAttribute('aria-pressed',String(mode===id));el(box).hidden=mode!==id;
  }
  dialog.querySelector('.ot-fields').scrollTop=0;warn('');render();
 }
 for(const key of ['All','One','Roof'])el(key).onclick=()=>tab(key);
 el('Edge').onchange=()=>{edge=Number(el('Edge').value);render();};
 el('Lines').onchange=el('Before').onchange=draw;
 const bind=(key,fn)=>{el(key).onclick=safe(fn);};
 for(const [key,x,y] of [['North',0,1],['South',0,-1],['West',-1,0],['East',1,0]]){
  bind(key,()=>{const step=number('Step',.1,240)/12;change({type:'move',east:x*step,north:y*step});});
 }
 for(const [key,dir] of [['Grow',1],['Shrink',-1],['In',-1],['Out',1]]){
  const all=key==='Grow'||key==='Shrink';
  bind(key,()=>change({type:all?'expand':'edge',feet:dir*number(all?'Step':'By',.1,240)/12}));
 }
 bind('Rotate',()=>change({type:'rotate',degrees:number('Angle',-180,180)}));
 bind('Scale',()=>change({type:'scale',feet:number('Length',.1,2000)}));
 bind('Split',()=>{change({type:'split'},edge+1);el('Free').checked=true;});
 bind('Remove',()=>change({type:'remove'}));
 bind('Add',()=>{
  const start=number('Start',0,2000);
  change({type:'section',start,width:number('Width',1/3,2000),depth:number('Depth',-100,100)},edge+(start>.04?2:0));
  fit();
 });
 for(const id of ['Shape','Pitch','Eave']){
  el(id).onchange=()=>{
   warn('');
   try{update(points(),roofOptions());}
   catch(e){syncRoof();warn(e.message+' Last valid settings restored.');}
  };
 }
 bind('Auto',()=>update(points(),{}));
 bind('Undo',()=>{const entry=stack.pop();if(entry){current=entry.current;edge=entry.edge;render();}});
 bind('Reset',()=>{if(current!==info)stack.push({current,edge});current=info;edge=0;render();fit();});
 bind('Apply',()=>{
  if(current!==info)apply(current);
  dialog.close();
 });
 tab('All');fit();
}

