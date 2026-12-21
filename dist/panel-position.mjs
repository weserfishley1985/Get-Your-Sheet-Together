import {axes,roofShiftSign,summarize} from './geometry.mjs';
import {wallPanelDefaults,wallPanelLayout} from './wall-panels.mjs';

// Both viewers express horizontal plan coordinates as (x, 0, -y).
export function panelBasis(roof,wall){
 if(roof){
  const {u,v}=axes(roof.bearing),sign=roofShiftSign(roof.bearing);
  return {kind:'roof',across:[sign*u.x,0,-sign*u.y],along:[v.x,-roof.pitch/12,-v.y]};
 }
 const dx=wall.b.x-wall.a.x,dy=wall.b.y-wall.a.y,span=Math.hypot(dx,dy);
 return {kind:'wall',across:[dx/span,0,-dy/span],along:[0,1,0]};
}

// Shifting by a whole coverage gives the same pattern. Only pointer and
// nudge input quantize to eighths. Preserve finer typed measurements.
export function panelShift(inches,width){
 const shift=Number((inches%width).toFixed(5));
 return Math.abs(shift)<1e-6||Math.abs(shift)>=width-1e-6?0:shift;
}

export function setupPanelPosition({getState,getViewer,enter,preview,checkpoint,render,sync,toast}){
 const find=selector=>document.querySelector(selector);
 const host=find('#three'),tip=find('#threeTip');
 const toggle=document.createElement('button');
 toggle.type='button';
 toggle.id='movePanels';
 toggle.textContent='Move panels';
 toggle.title='Slide all roof panels or all wall panels together';
 find('#focus3d').before(toggle);
 const box=document.createElement('section');
 box.id='panelPosition';
 box.hidden=true;
 box.setAttribute('aria-label','Panel position');
 box.innerHTML='<div class="pp-tools"><div role="group" aria-label="Panels to move"><button type="button" data-side="roof">Roof</button><button type="button" data-side="wall">Walls</button></div>'+
  '<div class="pp-amount"><button type="button" aria-label="Decrease shift by one eighth inch">−</button>'+
  '<label><input type="number" step="any" aria-label="Panel shift in inches" value="0"> in</label>'+
  '<button type="button" aria-label="Increase shift by one eighth inch">+</button></div>'+
  '<button type="button" class="pp-reset">Reset</button><button type="button" class="pp-done">Done</button></div>'+
  '<div class="pp-track" title="Drag to adjust the panel seams" aria-hidden="true"><span>↔</span></div>'+
  '<div class="pp-help"></div>';
 tip.prepend(box);
 const input=box.querySelector('input'),track=box.querySelector('.pp-track'),help=box.querySelector('.pp-help');
 const shortcuts={};
 // A second touch must not change the active group during a captured drag.
 box.addEventListener('pointerdown',e=>{
  if(drag){e.preventDefault();e.stopImmediatePropagation();}
 },true);
 let side='roof',drag=null,frame=0;
 const key=()=>side==='roof'?'settings':'wallPanels';
 const settings=()=>side==='roof'?getState().settings:{...wallPanelDefaults,...getState().wallPanels};
 const offset=()=>panelShift(settings().offsetInches||0,settings().width);
 function available(kind){
  const s=getState();
  return kind==='roof'?s.faces.length>0:Boolean(s.walls?.length||s.building?.parts?.length||s.building?.footprint?.length);
 }
 function show(value=offset()){
  const width=settings().width;
  if(document.activeElement!==input||drag)input.value=value;
  track.style.backgroundPositionX=(value/width*100/3)+'%';
  help.textContent='Drag the model panels or this strip · All '+(side==='roof'?'roof':'wall')+' panels · '+width+'″ coverage';
  for(const tab of box.querySelectorAll('[data-side]')){
   tab.disabled=!available(tab.dataset.side);
   tab.setAttribute('aria-pressed',String(tab.dataset.side===side));
  }
  box.querySelector('.pp-reset').disabled=!value;
 }
 function refresh(){
  for(const kind of ['roof','wall']){
   const s=kind==='roof'?getState().settings:getState().wallPanels;
   const shift=s?.offsetInches?panelShift(s.offsetInches,s.width):0;
   shortcuts[kind].textContent='Move '+kind+' panels'+(shift?' · '+shift+'″':'');
   shortcuts[kind].disabled=!available(kind);
  }
  toggle.disabled=!available('wall')&&!available('roof');
  if(box.hidden)return;
  if(toggle.disabled){close(false);return;}
  if(!available(side))side=available('roof')?'roof':'wall';
  show();
 }
 function open(kind){
  if(drag||!available(kind))return;
  side=kind;
  tip.classList.add('positioning');
  host.classList.add('positioning');
  box.hidden=false;
  enter();
  show();
 }
 function close(redraw=true){
  if(box.hidden)return;
  end(null,false,false);
  tip.classList.remove('positioning');
  host.classList.remove('positioning');
  box.hidden=true;
  if(redraw)render();
 }
 function withShift(value){
  const next={...settings()};
  if(value)next.offsetInches=value;
  else delete next.offsetInches;
  return {...getState(),[key()]:next};
 }
 function apply(value){
  if(drag||!Number.isFinite(value)){input.value=offset();return;}
  value=panelShift(value,settings().width);
  input.value=value;
  if(value===offset()){show();return;}
  const state=getState(),next=withShift(value);
  try{
   if(side==='roof'){
    const result=summarize(next.faces,next.origin,next.settings);
    if(result.rows.some(r=>!r.panels.length))throw Error('Check the roof width and panel limit before moving panels.');
   }else wallPanelLayout(next);
  }catch(error){toast(error.message);input.value=offset();render();return;}
  checkpoint();
  state[key()]=next[key()];
  if(side==='wall')state.wallPanels.show=true;
  else state.ui.showPanels=true;
  sync();
  render();
 }
 function begin(event){
  if(box.hidden)return;
  if(drag||event.isPrimary===false){event.stopImmediatePropagation();return;}
  if(event.button!==0)return;
  const target=event.currentTarget,startX=event.clientX;
  const scale=settings().width*4/track.clientWidth;
  const hit=target===track?{kind:side,delta:x=>(x-startX)*scale}:getViewer()?.panelDrag?.(event);
  if(!hit)return; // Keep orbit available on the background.
  event.preventDefault();
  event.stopImmediatePropagation();
  input.blur();
  side=hit.kind;
  const start=offset();
  drag={...hit,target,id:event.pointerId,start,value:start,startX,startY:event.clientY,state:getState()};
  target.setPointerCapture(event.pointerId);
  show(start);
 }
 function move(event){
  if(!drag||event.pointerId!==drag.id)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const {clientX:x,clientY:y}=event;
  const distance=drag.delta(x,y);
  if(!Number.isFinite(distance))return;
  const delta=Math.hypot(x-drag.startX,y-drag.startY)<2?0:Math.round(distance*8)/8;
  const value=panelShift(drag.start+delta,settings().width);
  if(value===drag.value)return;
  drag.value=value;
  show(value);
  if(!frame)frame=requestAnimationFrame(()=>{
   frame=0;
   if(!drag)return;
   try{preview(withShift(drag.value));}
   catch(error){end(null,false,false);show();render();toast(error.message);}
  });
 }
 function end(event,commit,redraw=true){
  if(!drag||event&&event.pointerId!==drag.id)return;
  if(event){
   event.stopImmediatePropagation();
   if(commit)move(event);
  }
  const last=drag;
  drag=null;
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  if(last.target.hasPointerCapture(last.id))last.target.releasePointerCapture(last.id);
  if(commit&&last.state===getState()&&last.value!==last.start)apply(last.value);
  else if(redraw){show();preview(getState());}
 }
 for(const target of [host,track]){
  target.addEventListener('pointerdown',begin,true);
  target.addEventListener('pointermove',move,true);
  target.addEventListener('pointerup',e=>end(e,true),true);
  target.addEventListener('pointercancel',e=>end(e,false),true);
  target.addEventListener('lostpointercapture',e=>{if(e.target===target)end(e,false);},true);
 }
 host.addEventListener('click',e=>{if(!box.hidden)e.stopImmediatePropagation();},true);
 window.addEventListener('blur',()=>end(null,false));
 document.addEventListener('keydown',event=>{
  if(box.hidden||event.key!=='Escape'||find('dialog[open]'))return;
  event.stopImmediatePropagation();
  event.preventDefault();
  if(drag)end(null,false);
  else {input.value=offset();close();toggle.focus();}
 },true);
 for(const kind of ['roof','wall']){
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='panel-move-shortcut';
  btn.onclick=()=>open(kind);
  find(kind==='roof'?'#showPanels':'#wallPanelsVisible').closest('label').after(btn);
  shortcuts[kind]=btn;
 }
 toggle.onclick=()=>open(available('roof')?'roof':'wall');
 for(const tab of box.querySelectorAll('[data-side]'))tab.onclick=()=>{if(!drag){side=tab.dataset.side;show();}};
 input.onchange=()=>apply(input.valueAsNumber);
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}};
 box.querySelectorAll('.pp-amount button').forEach((button,i)=>button.onclick=()=>apply(offset()+(i?1:-1)/8));
 box.querySelector('.pp-reset').onclick=()=>apply(0);
 box.querySelector('.pp-done').onclick=()=>{close();toggle.focus();};
 refresh();
 return {get active(){return !box.hidden;},refresh,close};
}
