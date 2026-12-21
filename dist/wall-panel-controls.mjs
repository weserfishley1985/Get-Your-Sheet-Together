import {panelShift} from './panel-position.mjs';
import {getPanelProfile} from './panel-catalog.mjs';
import {setupPanelCatalog} from './panel-catalog-controls.mjs';
import {wallPanelDefaults,wallPanelLayout} from './wall-panels.mjs';
import {showWallCutSheets} from './wall-cut-sheet.mjs';

const area=n=>n.toLocaleString('en-US',{maximumFractionDigits:1})+' sq ft';
function feet(length){
 const inches=Math.round(length*12);
 return Math.floor(inches/12)+'′ '+inches%12+'″';
}

export function setupWallPanelControls({getState,checkpoint,render,showDialog,viewPanels,onInvalid}){
 const section=document.querySelector('#wallPanelSettings');
 const find=selector=>section.querySelector(selector);
 const visible=find('#wallPanelsVisible'),breakdown=find('#wallBreakdown');
 const box=find('#wallCuts'),warning=find('#wallPanelWarning');
 const settings=()=>({...wallPanelDefaults,...getState().wallPanels});
 function openPanel(wallId,offsetFeet){
  const state=getState();
  try{showWallCutSheets({state,layout:wallPanelLayout(state),showDialog,wallId,offsetFeet});}
  catch(error){
   showDialog('Wall panel cut sheets','<p id="wallCutError" role="alert"></p>');
   document.querySelector('#wallCutError').textContent=error.message;
   return false;
  }
 }
 find('#wallPanelSheets').onclick=()=>openPanel();

 function setVisible(show){
  if(Boolean(getState().wallPanels?.show)===show)return;
  checkpoint();
  getState().wallPanels={...settings(),show};
 }
 visible.onchange=()=>{setVisible(visible.checked);render();};

 const catalog=setupPanelCatalog({
  host:section,surface:'wall',onInvalid,
  getCurrent(){
   const s=settings(),profile=getPanelProfile(s.profileId,'wall');
   return {...s,panelType:profile?.name||s.panelType||'Wall siding',gauge:s.gauge||''};
  },
  onApply({profile,panelType,gauge,width,maxLength,allowance,color,colorName,panStyle}){
   const state=getState(),prior=settings();
   const next={...prior,width,maxLength,allowance,color,colorName};
   if(next.offsetInches)next.offsetInches=panelShift(next.offsetInches,width);
   if(profile){
    next.profileId=profile.id;
    delete next.panelType;
   }else{
    delete next.profileId;
    next.panelType=panelType;
   }
   if(panStyle)next.panStyle=panStyle;else delete next.panStyle;
   if(gauge)next.gauge=gauge;else delete next.gauge;
   // Reject unbuildable strip counts before they reach the 3D renderer.
   if(width<prior.width){
    try{wallPanelLayout({...state,wallPanels:next});}
    catch(error){catalog.sync();onInvalid?.(error.message);return;}
   }
   checkpoint();
   state.wallPanels=next;
   render();
  },
  onView(){setVisible(true);viewPanels();}
 });

 function byWall(rows){
  box.replaceChildren();
  if(!rows.length){box.textContent='Add a wall or building to see quantities.';return;}
  for(const row of rows){
   const group=document.createElement('div'),link=document.createElement('button');
   link.type='button';
   link.textContent=row.name+' · '+row.count+(row.count===1?' panel':' panels');
   link.onclick=()=>openPanel(row.id);
   group.append(link);
   const note=(text,warn=false)=>{
    const line=document.createElement('p');
    if(warn)line.className='warning';
    line.textContent=text;
    group.append(line);
   };
   if(row.settings)note((getPanelProfile(row.settings.profileId,'wall')?.name||row.settings.panelType||'Wall panel')+' · '+row.settings.width+'″');
   const lengths=new Map();
   for(const panel of row.panels){
    if(!lengths.has(panel.length))lengths.set(panel.length,{count:0,over:panel.oversize});
    lengths.get(panel.length).count++;
   }
   for(const [length,{count,over}] of [...lengths].sort((a,b)=>a[0]-b[0])){
    note(count+' × '+feet(length)+(over?' · Over maximum':' · Within limit'),over);
   }
   if(row.masonryArea)note(area(row.masonryArea)+' masonry excluded');
   if(row.cutReview)note('Check the roof profile and opening heights before ordering.',true);
   box.append(group);
  }
 }

 // Coalesce geometry redraws and build the detailed list only on demand.
 // Keep the profile search, focus and scroll position during routine edits.
 let queued=false;
 function refresh(){
  visible.checked=Boolean(getState().wallPanels?.show);
  if(queued)return;
  queued=true;
  requestAnimationFrame(()=>{
   queued=false;
   const totals=find('#wallPanelTotals');
   try{
    const layout=wallPanelLayout(getState());
    const longest=layout.rows.reduce((n,row)=>Math.max(n,row.length||0),0);
    find('#wallCount').textContent=String(layout.count);
    find('#wallLongest').textContent=feet(longest);
    find('#wallNetArea').textContent=area(layout.area);
    find('#wallMasonryArea').textContent=area(layout.masonryArea);
    find('#wallMasonryRow').hidden=!layout.masonryArea;
    find('#wallOrderArea').textContent=area(layout.orderArea);
    totals.hidden=false;
    const reviews=layout.rows.filter(r=>r.cutReview).length;
    const messages=[];
    if(layout.oversize)messages.push(layout.oversize+(layout.oversize===1?' panel exceeds ':' panels exceed ')+layout.settings.maxLength+' ft.');
    if(reviews)messages.push(reviews+(reviews===1?' wall needs':' walls need')+' review. Check quantities by wall.');
    warning.hidden=!messages.length;
    warning.textContent=messages.join(' ');
    if(breakdown.open)byWall(layout.rows);else box.replaceChildren();
   }catch(error){
    totals.hidden=true;
    box.replaceChildren();
    warning.hidden=false;
    warning.textContent=error.message;
   }
  });
 }
 breakdown.ontoggle=refresh;
 refresh();
 return {openPanel,refresh,sync(){catalog.sync();refresh();}};
}
