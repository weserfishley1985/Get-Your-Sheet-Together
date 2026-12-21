import {getWalls} from './walls.mjs';
import {PANEL_CATALOG,getPanelProfile,panChoices} from './panel-catalog.mjs';

const inches=n=>n.toLocaleString('en-US',{maximumFractionDigits:3})+'″';
const hex=value=>/^#?[0-9a-f]{6}$/i.test(value)?'#'+value.replace('#','').toLowerCase():'';
const choices=new Map();
for(const profile of PANEL_CATALOG){
 if(!profile.uses.includes('wall'))continue;
 for(const width of profile.widths||[])choices.set(profile.id+'|'+width,{profile,width});
}

function add(parent,tag,text,cls){
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(text!==undefined)el.textContent=text;
 parent.append(el);
 return el;
}
function select(parent,label,options){
 const input=add(parent,'select');
 input.setAttribute('aria-label',label);
 for(const [value,text] of options)input.add(new Option(text,value));
 return input;
}

const sheet=`
<style>
#dialog:has(#materialZones){width:min(860px,96vw);max-width:96vw;max-height:94dvh;padding:0 20px;overscroll-behavior:contain;scrollbar-color:#365d76 #0b2236}
#dialog:has(#materialZones) .dialog-head{padding:14px 0 10px}
#dialog:has(#materialZones) h2{margin:0}
#materialZones{line-height:1.4;font-size:14px}
#materialZones .mz-top,#materialZones .mz-footer{position:sticky;background:#0b2236;z-index:1;display:flex;align-items:center;gap:8px;padding:12px 0}
#materialZones .mz-top{top:0;border-bottom:1px solid #34536c}
#materialZones .mz-footer{bottom:0;border-top:1px solid #34536c;justify-content:flex-end;flex-wrap:wrap}
#materialZones button,#materialZones select,#materialZones input{min-width:0;min-height:40px;padding:8px;margin:0;text-overflow:ellipsis;scroll-margin-block:120px}
#materialZones .mz-top button{flex:none;padding:8px 14px}
#materialZones .mz-top input{max-width:320px;margin-left:auto}
#materialZones p{font-size:13px;color:#b4ccdf;margin:12px 0}
#materialZones .mz-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);align-items:center;gap:6px 16px;padding:12px 0;border-top:1px solid #24445b}
#materialZones .mz-name{overflow-wrap:anywhere}
#materialZones .mz-row small{display:block;color:#9eb9cd;font-weight:400;margin-top:2px}
#materialZones .mz-row details{grid-column:1/-1}
#materialZones summary{color:#71dcff;cursor:pointer;font-size:13px;overflow-wrap:anywhere;padding:4px 0}
#materialZones .mz-fields{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.15fr);gap:10px;padding:10px 12px;background:#102e44;border-radius:8px}
#materialZones label{margin:0;font-size:13px}
#materialZones label select,#materialZones .mz-color{margin-top:5px}
#materialZones .mz-color{display:flex;gap:5px;align-items:center}
#materialZones input[type=color]{flex:0 0 42px;height:40px;padding:3px;cursor:pointer}
#materialZones .mz-fields small{grid-column:1/-1}
#materialZones [aria-invalid=true]{border-color:#ffbd71}
#materialZones [role=alert]{color:#ffcf92;flex:1 1 215px;font-size:13px}
@media(max-width:620px){
 #dialog:has(#materialZones){padding:0 12px;width:100vw;max-width:100vw;max-height:97dvh}
 #materialZones .mz-top{flex-wrap:wrap}
 #materialZones .mz-top button{flex:1}
 #materialZones .mz-top input{max-width:none}
 #materialZones .mz-row,#materialZones .mz-fields{grid-template-columns:minmax(0,1fr)}
 #materialZones input,#materialZones select,#materialZones button{min-height:44px;font-size:16px}
 #materialZones .mz-footer button{font-size:14px;flex:auto}
 #materialZones [role=alert]{flex-basis:100%}
}
@media(max-height:490px){#materialZones .mz-top,#materialZones .mz-footer{position:static}}
</style>
<div id="materialZones">
 <div class="mz-top">
  <button type="button" id="mzRoof">Roofs</button>
  <button type="button" id="mzWall">Walls</button>
  <input type="search" id="mzSearch" aria-label="Filter by surface name" placeholder="Find by name">
 </div>
 <p id="mzHint"></p>
 <div id="mzRows"></div>
 <p id="mzEmpty" hidden>No matching surfaces.</p>
 <div class="mz-footer">
  <span role="alert" id="mzError" hidden></span>
  <button type="button" id="mzCancel">Cancel</button>
  <button type="button" id="mzApply" class="primary">Apply materials</button>
 </div>
</div>`;

function wallEditor(row,wallId,name,panel,original,options){
 const key=original?.reference?'reference':original?original.profileId+'|'+original.width:'';
 const profile=options.cloneNode(true);
 profile.setAttribute('aria-label',name+' panel profile and width');
 row.append(profile);
 if(original&&!original.reference&&!choices.has(key))profile.add(new Option('Existing profile · keep unchanged',key));
 profile.value=key;
 const more=add(row,'details'),summary=add(more,'summary');
 const fields=add(more,'div',undefined,'mz-fields');
 const panLabel=add(fields,'label','Pan style');
 const pan=select(panLabel,name+' pan style',[]);
 const gauges=['22 ga','24 ga','26 ga','29 ga'];
 if(original?.gauge&&!gauges.includes(original.gauge))gauges.push(original.gauge);
 const gauge=select(add(fields,'label','Gauge'),name+' gauge',[
  ['','Default'+(panel.gauge?' · '+panel.gauge:'')],...gauges.map(g=>[g,g])
 ]);
 gauge.value=original?.gauge||'';
 const color=add(fields,'div');
 const caption=add(color,'label','Color (hex)');
 const pair=add(color,'div',undefined,'mz-color');
 const picker=add(pair,'input'),code=add(pair,'input');
 code.id='mzHex'+row.dataset.index;
 caption.htmlFor=code.id;
 code.setAttribute('aria-label',name+' color hex');
 code.maxLength=7;
 code.placeholder='Default';
 code.value=original?.color||'';
 picker.type='color';
 picker.setAttribute('aria-label',name+' color picker');
 const hint=add(fields,'small','Leave color blank to follow the project wall color.');
 const current=()=>choices.get(profile.value);
 function showFinish(){
  const value=hex(code.value.trim());
  picker.value=value||hex(panel.color||'')||'#82949e';
  code.setAttribute('aria-invalid',String(Boolean(code.value.trim()&&!value)));
  const style=pan.selectedOptions[0]?.textContent?.split(' · ')[0];
  summary.textContent=['Finish',style,gauge.value,value||'Default color'].filter(Boolean).join(' · ');
 }
 function sync(){
  const item=current();
  more.hidden=!item;
  if(!item)return;
  const styles=panChoices(item.profile,item.width);
  pan.replaceChildren();
  for(const s of styles)pan.add(new Option(s.label,s.id));
  if(profile.value===key&&styles.some(s=>s.id===original?.panStyle))pan.value=original.panStyle;
  panLabel.hidden=!styles.length;
  hint.textContent='Leave color blank to follow the project wall color.'+(item.profile.note?' '+item.profile.note:'');
  showFinish();
 }
 profile.onchange=sync;
 pan.onchange=gauge.onchange=code.oninput=showFinish;
 picker.oninput=()=>{code.value=picker.value;showFinish();};
 sync();
 const untouched=()=>key===profile.value&&initialPan===pan.value&&gauge.value===(original?.gauge||'')&&code.value===(original?.color||'');
 const initialPan=pan.value;
 return {more,code,read(){
  if(untouched())return original;
  if(profile.value==='')return null;
  if(profile.value==='reference')return {wallId,reference:true};
  const item=current();
  if(!item)throw Error('Choose a listed profile or Wall default.');
  const value=hex(code.value.trim());
  if(code.value.trim()&&!value)throw Error('Enter six hex digits, such as #82949e, or clear the color.');
  const result={...original,wallId,profileId:item.profile.id,width:item.width};
  delete result.reference;
  if(profile.value!==key||pan.value!==initialPan){
   if(pan.value)result.panStyle=pan.value;
   else delete result.panStyle;
  }
  if(gauge.value)result.gauge=gauge.value;
  else delete result.gauge;
  if(value!==hex(original?.color||'')){
   if(value){result.color=value;result.colorName='Custom '+value;}
   else{delete result.color;delete result.colorName;}
  }
  return result;
 }};
}

// Stage edits in the dialog. One Apply becomes one undo step for both lists.
export function setupMaterialZones({getState,checkpoint,render,showDialog,toast}){
 const el=id=>document.getElementById(id);
 const anchor=document.querySelector('.live-price');
 if(!anchor||el('materialZoneSetup'))return;
 const button=document.createElement('button');
 button.id='materialZoneSetup';
 button.className='full';
 button.type='button';
 button.style.cssText='margin:-8px 0 18px;min-height:44px;color:#86e2ff;font-weight:600';
 button.textContent='Roof & wall materials';
 anchor.after(button);
 button.onclick=()=>{
  const state=getState(),walls=getWalls(state),panel=state.wallPanels||{};
  const original=panel.overrides||[],byWall=new Map(original.map(v=>[v.wallId,v]));
  const faces=state.faces||[];
  if(!faces.length&&!walls.length)return toast('Add a roof or wall to choose its material.');
  showDialog('Roof & wall materials',sheet);
  const dialog=el('dialog'),rows=el('mzRows'),find=el('mzSearch'),error=el('mzError');
  const roof=el('mzRoof'),wall=el('mzWall');
  const defaultName=getPanelProfile(panel.profileId,'wall')?.name||panel.panelType;
  const options=document.createElement('select');
  options.add(new Option('Wall default',''));
  options.add(new Option('Reference only · no siding','reference'));
  const groups=new Map();
  for(const [key,{profile,width}] of choices){
   if(!groups.has(profile.group)){
    const group=add(options,'optgroup');
    group.label=profile.group;
    groups.set(profile.group,group);
   }
   groups.get(profile.group).append(new Option(inches(width)+' · '+profile.name+(profile.shape?'':' · reference'),key));
  }
  const roofs=[],sides=[];
  function makeRow(surface,i,side){
   const row=add(rows,'div',undefined,'mz-row');
   row.dataset.index=String(i);
   const name=surface.name||((side?'Wall ':'Roof ')+(i+1));
   const label=add(row,'div',name,'mz-name');
   add(label,'small',side?surface.widthFeet.toLocaleString('en-US',{maximumFractionDigits:2})+' ft wide':
    'Roof plane '+(i+1)+' · '+surface.pitch+'/12');
   const info={row,name,surface};
   if(side){
    sides.push({...info,...wallEditor(row,surface.id,name,panel,byWall.get(surface.id),options)});
   }else{
    const input=select(row,name+' roof covering',[['','Metal panels'],['membrane','Membrane'],['deck','Deck']]);
    input.value=surface.covering||'';
    roofs.push({...info,input});
   }
  }
  faces.forEach((face,i)=>makeRow(face,i,false));
  let active;
  function filter(){
   const query=find.value.trim().toLowerCase();
   let count=0;
   for(const list of [roofs,sides])for(const item of list){
    item.row.hidden=list!==active||!item.name.toLowerCase().includes(query);
    if(!item.row.hidden)count++;
   }
   el('mzEmpty').hidden=count!==0;
  }
  function tab(side){
   if(side&&!sides.length)walls.forEach((w,i)=>makeRow(w,i,true));
   active=side?sides:roofs;
   for(const [b,on] of [[roof,!side],[wall,side]]){
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',String(on));
   }
   const defaults=[defaultName,panel.width&&inches(panel.width)].filter(Boolean).join(' · ');
   el('mzHint').textContent=side?
    'Wall default'+(defaults?' · '+defaults:'')+'. Choose a panel to edit its finish. Choose Wall default to clear the override. Pricing uses one wall rate for all profiles.':
    'Choose each roof covering. Membrane and deck areas are excluded from metal roof panel quantities.';
   find.value='';
   find.hidden=(side?walls:faces).length<6;
   filter();
   dialog.scrollTop=0;
  }
  roof.textContent='Roofs ('+faces.length+')';
  wall.textContent='Walls ('+walls.length+')';
  roof.disabled=!faces.length;
  wall.disabled=!walls.length;
  roof.onclick=()=>tab(false);
  wall.onclick=()=>tab(true);
  find.oninput=filter;
  el('mzCancel').onclick=()=>dialog.close();
  el('mzApply').onclick=()=>{
   const next=new Map(byWall);
   for(const item of sides){
    try{
     const value=item.read();
     if(value)next.set(item.surface.id,value);
     else next.delete(item.surface.id);
    }catch(e){
     tab(true);
     item.more.open=true;
     error.textContent=item.name+' · '+e.message;
     error.hidden=false;
     item.code.focus();
     return;
    }
   }
   const overrides=Array.from(next.values());
   const updates=roofs.filter(r=>(r.surface.covering||'')!==r.input.value);
   const changed=sides.length&&JSON.stringify(original)!==JSON.stringify(overrides);
   if(!updates.length&&!changed)return dialog.close();
   checkpoint();
   for(const {surface,input} of updates){
    if(input.value)surface.covering=input.value;
    else delete surface.covering;
   }
   if(changed){
    if(overrides.length)panel.overrides=overrides;
    else delete panel.overrides;
    state.wallPanels=panel;
   }
   dialog.close();
   render();
   toast('Materials updated. Review panel quantities before ordering.');
  };
  tab(!faces.length);
 };
}
