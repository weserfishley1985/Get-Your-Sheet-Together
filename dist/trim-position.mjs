import {readTrimSettings,roofTrimLayout,trimTypes} from './roof-trim.mjs';
import {trimPoint,trimShift} from './trim-joints.mjs';

const measure=n=>Number(n.toFixed(3))+'″';

// Recover distance on the inclined 3D line, correcting screen-space
// interpolation for perspective. SVG supplies equal endpoint weights.
export function trimAxis(a,b,length){
 const dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;
 if(d2<16||a.w<=0||b.w<=0)return null;
 return (x,y)=>{
  const u=((x-a.x)*dx+(y-a.y)*dy)/d2,t=Math.max(0,Math.min(1,u));
  const divisor=(1-u)*b.w+u*a.w;
  return {distance:Math.hypot(x-a.x-dx*t,y-a.y-dy*t),station:divisor>1e-8?length*u*a.w/divisor:NaN};
 };
}
export function shiftedTrim(settings,key,delta,all,reset=false){
 const offsets={...settings.offsets},repeat=12*settings.stockLength-(settings.lapInches||0);
 for(const [k] of trimTypes){
  if(k===key||all&&settings[k])offsets[k]=reset?0:trimShift((offsets[k]||0)+delta,repeat);
 }
 return readTrimSettings({...settings,offsets});
}

export function setupTrimPosition({getState,getViewer,checkpoint,render,enter,toast}){
 const $=id=>document.getElementById(id),host=$('three'),tip=$('threeTip');
 const toggle=document.createElement('button');
 toggle.type='button';toggle.textContent='Move trim';toggle.id='moveTrim';
 toggle.title='Drag stock seams along the building trim';
 $('trim3d').after(toggle);
 const guide=document.createElementNS('http://www.w3.org/2000/svg','svg');
 guide.id='trimGuide';guide.setAttribute('aria-hidden','true');
 host.after(guide);
 const help=document.createElement('span');
 help.id='trimLegend';help.textContent='Drag gold dots · ○ Start';help.hidden=true;
 guide.after(help);
 const box=document.createElement('section');
 box.hidden=true;box.id='trimPosition';box.setAttribute('aria-label','Trim seam position');
 box.innerHTML='<div class="tm-top"><select aria-label="Trim run"></select>'+
  '<select aria-label="Trim to move"><option value="all">All trim</option><option value="type">Matching type</option></select>'+
  '<button type="button" class="tm-done">Done</button></div>'+
  '<div class="tm-adjust"><label>Shift <input type="number" step="any" aria-label="Trim shift in inches"> in</label>'+
  '<button type="button" class="tm-less" aria-label="Decrease trim shift by one eighth inch">−</button>'+
  '<button type="button" class="tm-more" aria-label="Increase trim shift by one eighth inch">+</button>'+
  '<button type="button" class="tm-reset">Reset</button><button type="button" class="tm-stock">Stock</button></div>'+
  '<div class="tm-track" title="Drag trim along the selected run" aria-hidden="true"></div>'+
  '<div class="tm-status" role="status"></div>';
 tip.prepend(box);
 const [runs,scope]=box.querySelectorAll('select'),input=box.querySelector('input');
 const find=q=>box.querySelector(q),strip=find('.tm-track'),status=find('.tm-status');
 let layout,current,drag,frame=0;
 const offset=()=>layout.settings.offsets?.[current.key]||0;
 const all=()=>scope.value==='all';
 function project(member){
  const viewer=getViewer();
  if(!viewer?.projectTrim)return;
  const [a,b]=member.axis.map(p=>viewer.projectTrim(p));
  if(!a||!b)return;
  const projectOn=trimAxis(a,b,12*member.length);
  if(projectOn)return {a,b,projectOn};
 }
 // Cyan denotes the selected run. Only this guide is drawn above the model.
 // Permanent joint lines are rendered at surface depth by each viewer.
 function overlay(){
  guide.replaceChildren();
  if(box.hidden||!current)return;
  const projected=project(current);
  if(!projected)return;
  const {a,b}=projected;
  function add(tag,attrs){
   const node=document.createElementNS(guide.namespaceURI,tag);
   for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
   guide.append(node);return node;
  }
  const line={x1:a.x,y1:a.y,x2:b.x,y2:b.y};
  add('line',{...line,stroke:'#082334','stroke-width':4,opacity:.8});
  add('line',{...line,stroke:'#56e8ff','stroke-width':2});
  add('circle',{cx:a.x,cy:a.y,r:4,fill:'#092737',stroke:'#56e8ff','stroke-width':2});
  const viewer=getViewer();
  let label,nearest=Infinity;
  for(const inches of current.seams){
   const p=viewer.projectTrim(trimPoint(...current.axis,inches/(current.length*12)));
   if(!p||p.w<=0||p.x<0||p.y<0||p.x>host.clientWidth||p.y>host.clientHeight)continue;
   add('circle',{cx:p.x,cy:p.y,r:5,fill:'#ffc65e',stroke:'#152a36','stroke-width':1.8});
   const gap=Math.abs(inches-(drag?drag.first+drag.delta:0));
   if(gap<nearest){nearest=gap;label={p,inches};}
  }
  if(label){
   const {p,inches}=label;
   const x=Math.max(50,Math.min(host.clientWidth-50,p.x)),y=p.y<44?p.y+23:p.y-23;
   add('rect',{x:x-43,y:y-11,width:86,height:22,rx:6,fill:'#082131',stroke:'#d6a249'});
   add('text',{x,y:y+4,'text-anchor':'middle',fill:'#ffdd91','font-size':12,'font-weight':700}).textContent=measure(inches);
  }
 }
 host.addEventListener('trim-view',overlay);
 function show(){
  const m=current,s=m.stock;
  input.value=offset();
  const single=s.pieces===1;
  input.disabled=find('.tm-more').disabled=find('.tm-less').disabled=single;
  find('.tm-reset').disabled=all()?!trimTypes.some(([key])=>layout.settings[key]&&layout.settings.offsets?.[key]):!offset();
  strip.classList.toggle('fixed',single);
  const marks=m.seams.map(x=>{
   const tick=document.createElement('i');tick.style.left=x/(m.length*12)*100+'%';return tick;
  });
  strip.replaceChildren(...marks);
  const total=layout.totals.reduce((n,t)=>n+t.pieces,0);
  status.textContent=m.limited?'Too many joints to display. Check the stock settings.':
   single?'One piece · No joint needed. Choose a longer run or shorter stock.':
   'First seam '+measure(s.firstSeam)+' · End cut '+measure(s.last)+' · '+s.pieces+' pieces · '+total+' total';
  strip.title=single?'One unbroken piece':m.seams.length<=60?'Seams from start · '+m.seams.map(measure).join(' · '):'Drag to shift the trim';
  overlay();
 }
 function refresh(){
  toggle.disabled=!(getState().faces.length||getState().walls?.length);
  if(box.hidden)return;
  const next=roofTrimLayout(getState());
  if(!next.segments.length){close(false);return;}
  layout=next;
  current=next.segments.find(m=>m.label===current?.label&&m.detail===current?.detail)||
   next.segments.find(m=>m.key==='ridgeCap'&&m.pieces>1)||next.segments.find(m=>m.pieces>1)||next.segments[0];
  runs.replaceChildren(...next.segments.map(m=>new Option(m.label+' · '+Number(m.length.toFixed(2))+' ft · '+m.detail,m.id)));
  runs.value=String(current.id);
  show();
 }
 function open(){
  const next=roofTrimLayout(getState());
  if(!next.segments.length){
   $('roofTrimSetup').click();
   toast('Choose the trim types, then select Apply & move seams.');
   return;
  }
  box.hidden=false;tip.classList.add('trim-positioning');host.classList.add('moving-trim');
  refresh();enter();
  help.hidden=false;
 }
 function close(redraw=true){
  if(box.hidden)return;
  cancel(false);box.hidden=true;help.hidden=true;
  host.classList.remove('moving-trim');tip.classList.remove('trim-positioning');guide.replaceChildren();
  if(redraw)render();
 }
 function paint(settings){
  layout=roofTrimLayout({...getState(),trim:settings});
  current=layout.segments[current.id];
  show();getViewer()?.setTrimSeams?.(layout);
 }
 function apply(settings){
  if(JSON.stringify(settings.offsets||{})===JSON.stringify(getState().trim?.offsets||{})){
   paint(getState().trim);return;
  }
  checkpoint();getState().trim=settings;render();
 }
 function nudge(delta,reset=false){
  if(!drag&&Number.isFinite(delta))apply(shiftedTrim(layout.settings,current.key,delta,all(),reset));
  else show();
 }
 // Prefer a handle already selected, then the actual visible mesh. A
 // narrow edge may be smaller than one pixel, so allow a small pick radius.
 function pick(e,rect){
  const x=e.clientX-rect.left,y=e.clientY-rect.top;
  const run=project(current),active=run?.projectOn(x,y);
  if(active?.distance<=7){
   const length=Math.hypot(run.b.x-run.a.x,run.b.y-run.a.y);
   if(current.seams.some(s=>Math.abs(s-active.station)*length/(12*current.length)<7))return current;
  }
  const id=getViewer()?.pickTrim?.(e);
  if(layout.segments[id])return layout.segments[id];
  let best=6,found;
  for(const m of layout.segments){
   const hit=project(m)?.projectOn(x,y);
   if(hit&&hit.distance<best){best=hit.distance;found=m;}
  }
  return found;
 }
 function select(member){
  current=member;runs.value=String(member.id);show();
 }
 function start(e){
  if(box.hidden)return;
  if(drag||e.isPrimary===false){e.stopImmediatePropagation();return;}
  if(e.button!==0)return;
  const target=e.currentTarget,rect=target.getBoundingClientRect();
  const m=target===strip?current:pick(e,rect);
  if(!m)return;
  e.preventDefault();e.stopImmediatePropagation();
  input.blur();
  select(m);
  if(m.pieces===1||m.limited)return;
  const p=target===strip?null:project(m);
  if(!p&&target!==strip){toast('Rotate the model or drag the trim strip.');return;}
  const station=(x,y)=>target===strip?(x-rect.left)*12*m.length/rect.width:p.projectOn(x-rect.left,y-rect.top).station;
  drag={target,id:e.pointerId,station,first:station(e.clientX,e.clientY),x:e.clientX,y:e.clientY,
   original:layout.settings,settings:layout.settings,state:getState(),key:m.key,all:all(),delta:0};
  target.setPointerCapture(e.pointerId);
 }
 function move(e){
  if(!drag||e.pointerId!==drag.id)return;
  e.preventDefault();e.stopImmediatePropagation();
  const dx=drag.station(e.clientX,e.clientY)-drag.first;
  const delta=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<2?0:Math.round(dx*8)/8;
  if(!Number.isFinite(delta)||delta===drag.delta)return;
  drag.delta=delta;
  drag.settings=shiftedTrim(drag.original,drag.key,delta,drag.all);
  if(!frame)frame=requestAnimationFrame(()=>{
   frame=0;
   if(drag&&drag.state===getState())paint(drag.settings);
  });
 }
 function release(){
  const last=drag;drag=null;
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  if(last.target.hasPointerCapture(last.id))last.target.releasePointerCapture(last.id);
  return last;
 }
 function cancel(redraw=true){
  if(!drag)return;
  const last=release();
  if(redraw&&last.state===getState())paint(last.original);
 }
 for(const target of [host,strip]){
  target.addEventListener('pointerdown',start,true);
  target.addEventListener('pointermove',move,true);
  target.addEventListener('pointerup',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   move(e);
   const last=release();
   if(last.state===getState())apply(last.settings);
  },true);
  for(const type of ['pointercancel','lostpointercapture'])target.addEventListener(type,e=>{
   if(e.target===target&&drag?.id===e.pointerId)cancel();
  },true);
 }
 host.addEventListener('click',e=>{if(!box.hidden)e.stopImmediatePropagation();},true);
 box.addEventListener('pointerdown',e=>{if(drag){e.preventDefault();e.stopImmediatePropagation();}},true);
 window.addEventListener('blur',()=>cancel());
 document.addEventListener('keydown',e=>{
  if(box.hidden||e.key!=='Escape'||document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(drag)cancel();else{input.value=offset();close();toggle.focus();}
 },true);
 runs.onchange=()=>{if(!drag)select(layout.segments[Number(runs.value)]);};
 scope.onchange=()=>show();
 input.onchange=()=>nudge(input.valueAsNumber-offset());
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}};
 find('.tm-less').onclick=()=>nudge(-.125);
 find('.tm-more').onclick=()=>nudge(.125);
 find('.tm-reset').onclick=()=>nudge(0,true);
 find('.tm-done').onclick=()=>{close();toggle.focus();};
 find('.tm-stock').onclick=()=>$('roofTrimSetup').click();
 toggle.onclick=open;
 refresh();
 return {open,close,refresh,get active(){return !box.hidden;}};
}
