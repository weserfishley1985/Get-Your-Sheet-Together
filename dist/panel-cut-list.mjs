import {getPanelProfile,selectedPan} from './panel-catalog.mjs';
import {wallPanelLayout} from './wall-panels.mjs';
import {showWallCutSheets} from './wall-cut-sheet.mjs';
import {chimneyGroups,penetrationCuts} from './chimney-geometry.mjs';

const escapeText = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ftIn = inches=>Math.floor(inches/12)+'′ '+inches%12+'″';
const sum = rows=>rows.reduce((n,r)=>n+r.qty,0);
function ranges(numbers){
 const parts=[];
 for(let i=0;i<numbers.length;i++){
  const start=numbers[i];
  while(numbers[i+1]===numbers[i]+1)i++;
  parts.push(start===numbers[i]?String(start):start+'–'+numbers[i]);
 }
 return parts.join(', ');
}

// Each surface owns its order lengths. Never combine planes or walls with the same name.
function groupSurface(surface,wall,cuts){
 const groups=new Map();
 for(const p of surface.panels){
  const inches=Math.round(p.length*12);
  const chimney=cuts?.get(p)?.join(', ');
  const key=chimney?inches+' / '+chimney:inches;
  if(!groups.has(key))groups.set(key,{inches,qty:0,numbers:[],withOpenings:0,review:false,oversize:false,...(chimney?{chimney}:{})});
  const group=groups.get(key);
  group.qty++;
  group.numbers.push(wall?p.stripNumber:p.index);
  if(chimney||p.cutouts?.length&&!surface.infill)group.withOpenings++;
  group.oversize ||= !!p.oversize;
  group.review ||= !!(p.cutReview||surface.cutReview);
 }
 return [...groups.values()].map(g=>({...g,numbers:ranges(g.numbers)}));
}
function shiftNote(settings){
 return settings.offsetInches?'Panel shift '+settings.offsetInches+'″':'';
}
function edgeWidths(panels){
 const values=[...new Set([panels[0],panels.at(-1)])].filter(p=>p&&Number.isFinite(p.installedWidthInches));
 return values.map(p=>'#'+(p.stripNumber||p.index)+' spans '+Number(p.installedWidthInches.toFixed(3))+'″').join(' · ');
}
function section(kind,settings,rows,materials,cuts){
 const wall=kind==='wall';
 const profile=getPanelProfile(settings.profileId,kind);
 const name=profile?.name||(wall?settings.panelType||'Wall siding':materials.panelType);
 const pan=selectedPan(profile,settings.width,settings.panStyle)?.label;
 const surfaces=rows.map(r=>{
  const groups=groupSurface(r,wall,cuts);
  const effective=r.settings||settings;
  const local=wall?getPanelProfile(effective.profileId,'wall'):null;
  return {...(wall?{settings:effective,spec:{name:local?.name||effective.panelType||name,
    pan:selectedPan(local,effective.width,effective.panStyle)?.label,
    gauge:effective.gauge||'',finish:effective.colorName}}:{}),...(settings.offsetInches?{edgeNote:edgeWidths(r.panels)}:{}),name:wall?r.name:r.face.name,id:wall?r.id:r.face.id,groups,qty:sum(groups),review:!!r.cutReview,
   ...(r.finish?{masonryArea:r.masonryArea,base:r.finish.height}:{}),...(r.infill?{infill:true}:r.baseHeight?{raised:r.baseHeight}:{})};
 });
 return {kind,label:wall?'Walls':'Roof & canopies',name,pan,finish:wall?settings.colorName:materials.colorName,
  color:settings.color,gauge:wall?settings.gauge||'':materials.gauge,settings,surfaces,qty:sum(surfaces)};
}
export function panelSchedule(state,summary){
 const layout=wallPanelLayout(state);
 const chimneys=chimneyGroups(state);
 const roof=section('roof',state.settings,summary.rows,state.materials,chimneys.length?penetrationCuts(state,summary):null);
 const wall=section('wall',layout.settings,layout.rows,state.materials);
 if(layout.rows.some(r=>r.panelSettings))wall.mixed=true;
 return {roof,wall,layout,total:roof.qty+wall.qty,matched:!!state.settings.groupPanelLengths,
  ...(chimneys.length?{chimneys:chimneys.map(({id,footprint})=>({id,footprint}))}:{})};
}
// Keep ordinary feet labels and show fractional foot dimensions such as
// masonry courses in inches instead of long decimal expansions.
function baseLabel(feet){
 if(Number.isInteger(feet))return feet+' ft';
 const inches=Number((feet*12).toFixed(3));
 return inches+(inches===1?' inch':' inches');
}
function csvCell(value){
 const text=String(value??'');
 return '"'+(/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'":'')+text.replace(/"/g,'""')+'"';
}
export function cutListCsv(schedule){
 const rows=['Plane or wall,Coverage width (in),Length (ft),Quantity,Status,Section,Profile,Gauge,Pan,Finish,Order length (in),Panel numbers,Panels with opening cuts,End allowance (in),Max length (ft),Basis'];
 for(const group of [schedule.roof,schedule.wall]){
  for(const surface of group.surfaces)for(const g of surface.groups){
   const s=surface.spec?{...group,...surface.spec,settings:surface.settings}:group;
   const status=[g.oversize?'EXCEEDS MAX LENGTH':'',g.review?'REVIEW WALL GEOMETRY':'',g.chimney?'CHIMNEY '+g.chimney+' - FULL BLANK, VERIFY FLASHING AND FIELD CUT':'','FIELD VERIFY'].filter(Boolean).join(' / ');
   const basis=surface.infill?'Gable infill. Verify top and lower roof slope cuts.':surface.raised&&!(surface.base>surface.raised)?'Raised wall. Measure opening cuts from '+baseLabel(surface.raised)+' above floor.':surface.base?'Siding begins '+baseLabel(surface.base)+' above floor at masonry. Measure opening cuts from there.':s.kind==='wall'?'Full-height blank. See wall cut sheets for top cuts and openings.':'Sloped roof blank.';
   rows.push([csvCell(surface.name),s.settings.width,(g.inches/12).toFixed(4),g.qty,csvCell(status),csvCell(s.label),
    csvCell(s.name),csvCell(s.gauge),csvCell(s.pan),csvCell(s.finish),g.inches,csvCell(g.numbers),g.withOpenings,
    s.settings.allowance,s.settings.maxLength,csvCell(basis+' '+(s.settings.offsetInches?shiftNote(s.settings)+' · '+surface.edgeNote+'. ':'')+(schedule.matched?'Lengths matched within 1 inch per surface.':'Rounded up to whole inches.'))].join(','));
  }
 }
 return rows.join('\r\n');
}
function tableHead(s){
 if(s.mixed)return '<div class="cl-title"><h3>Walls</h3><span>'+s.qty+' panels</span></div><p>Profile and coverage are listed by wall.</p>';
 const spec=[s.name,s.pan,s.gauge,s.finish].filter(Boolean).join(' · ');
 return '<div class="cl-title"><h3>'+escapeText(s.label)+'</h3><span>'+s.qty+' panels</span></div>'+
  '<p class="cl-spec">'+escapeText(spec)+'</p><p>'+s.settings.width+'″ coverage · '+s.settings.maxLength+' ft limit · '+s.settings.allowance+'″ end allowance'+(s.settings.offsetInches?' · '+escapeText(shiftNote(s.settings)):'')+'</p>';
}
function tableRow(g,first,wall){
 const warnings=[g.oversize?'Over length limit':'',g.review?'Review wall geometry':'',g.chimney?'Chimney '+g.chimney+' · panels '+g.numbers:''].filter(Boolean);
 const check=warnings.join(' · ') || (wall?(g.withOpenings?g.withOpenings+' with openings':'No openings'):'Within limit');
 return '<tr><th scope="row">'+escapeText(first)+'</th><td>'+ftIn(g.inches)+'</td><td>'+g.qty+'</td><td'+
  (warnings.length?' class="cl-warn"':'')+'>'+check+'</td></tr>';
}
function cutTable(s,surface){
 const wall=!!surface;
 const body=wall?surface.groups.map(g=>tableRow(g,g.numbers,true)).join(''):
  s.surfaces.map(plane=>plane.groups.map((g,i)=>tableRow(g,plane.name+(i===0&&plane.edgeNote?' · '+plane.edgeNote:''),false)).join('')).join('');
 return '<table aria-label="'+escapeText(surface?.name||s.label)+'"><thead><tr><th>'+(wall?'Strip':'Plane')+'</th><th>Order length</th><th>Qty</th><th>'+(wall?'Field cuts':'Check')+'</th></tr></thead><tbody>'+body+'</tbody></table>';
}

export function showPanelCutList({state,schedule,showDialog,exportCuts,exportCutsPdf}){
 const {roof,wall,total,layout}=schedule;
 const dialog=document.getElementById('dialog');
 if(!total&&!layout.masonryArea){showDialog('Panel cut list','<p>Add a roof or wall to calculate cuts.</p>');return;}
 const walls=wall.surfaces.map((w,i)=>{
  if(!w.qty&&!w.masonryArea)return '';
  const finish=w.masonryArea?'<p class="cl-spec">Masonry '+(w.base?'up to '+baseLabel(w.base):'to roofline')+' · '+w.masonryArea.toFixed(1)+' ft² excluded from siding</p>':'';
  return '<section class="cl-wall" data-wall="'+i+'"><div class="cl-wall-head"><h4>'+escapeText(w.name)+
   ' <span>· '+w.qty+' panels</span></h4><button data-sheets="'+i+'" aria-label="Cut sheets for '+escapeText(w.name)+'">'+(w.qty?'Cut sheets':'View finish')+'</button></div>'+
   (wall.mixed?'<p class="cl-spec">'+escapeText([w.spec.name,w.settings.width+'″',w.spec.pan,w.spec.gauge,w.spec.finish].filter(Boolean).join(' · '))+'</p>':'')+
   finish+(w.edgeNote?'<p class="cl-spec">'+escapeText(w.edgeNote)+'</p>':'')+(w.qty?cutTable(wall,w):'')+'</section>';
 }).join('');
 const warning=wall.surfaces.filter(w=>w.review).map(w=>'<p class="cl-warn">Review the openings and top profile for '+escapeText(w.name)+'.</p>').join('');
 const filters=[['all','All',total],['roof','Roof',roof.qty],['wall','Walls',wall.qty]].filter(f=>f[2]>0||!!layout.masonryArea&&f[0]!=='roof');
 const wallPicker=wall.qty||layout.masonryArea?'<label class="cl-pick">Wall<select id="clWall"><option value="">All walls</option>'+
   wall.surfaces.map((w,i)=>w.qty||w.masonryArea?'<option value="'+i+'">'+escapeText(w.name)+' ('+w.qty+')</option>':'').join('')+'</select></label>':'';
 const markup='<div id="panelSchedule"><div class="cl-bar"><div class="cl-filters" role="group" aria-label="Panel sections">'+
  filters.map(([key,label,qty])=>'<button data-section="'+key+'" aria-pressed="'+(key==='all')+'">'+label+' <b>'+qty+'</b></button>').join('')+
  '</div><div class="cl-files"><button class="cl-export">Export all CSV</button>'+
  (exportCutsPdf&&total?'<button class="cl-pdf">All cuts PDF</button>':'')+'</div></div>'+
  (roof.qty?'<section class="cl-roof">'+tableHead(roof)+(schedule.chimneys?'<p class="cl-warn">Chimney crossings use full blanks. Verify opening size, flashing and clearances before cutting.</p>':'')+cutTable(roof)+'</section>':'')+
  (wall.qty||layout.masonryArea?'<section class="cl-walls">'+tableHead(wall)+
   (layout.masonryArea?'<p class="cl-spec">'+layout.area.toFixed(1)+' ft² net siding · '+layout.masonryArea.toFixed(1)+' ft² masonry excluded</p>':'')+
   '<p>Blanks start at the wall base or top of masonry. Check sloped edges, doors and windows on the cut sheets.</p>'+warning+wallPicker+walls+'</section>':'')+
  '<p class="cl-note">'+(schedule.matched?'Lengths within 1″ may share an order size on the same plane or wall. ':'Lengths round up to whole inches. ')+
  'Verify all dimensions and allowances before ordering. No offcut reuse or engineered laps included.</p></div>';
 function render(filter='all',wallIndex='',position=0,returnTo){
  showDialog('Panel cut list',markup);
  const root=document.getElementById('panelSchedule');
  const picker=root.querySelector('#clWall');
  const buttons=root.querySelectorAll('[data-section]');
  function applySection(key){
   for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.section===key));
   const roofBox=root.querySelector('.cl-roof'),wallBox=root.querySelector('.cl-walls');
   if(roofBox)roofBox.hidden=key==='wall';
   if(wallBox)wallBox.hidden=key==='roof';
   filter=key;
   dialog.scrollTop=0;
  }
  function applyWall(value){
   for(const node of root.querySelectorAll('[data-wall]'))node.hidden=!!value&&node.dataset.wall!==value;
   if(picker)picker.value=value;
  }
  for(const button of buttons)button.onclick=()=>{applyWall('');applySection(button.dataset.section)};
  if(picker)picker.onchange=()=>{applySection('wall');applyWall(picker.value)};
  root.querySelector('.cl-export').hidden=!total;
  root.querySelector('.cl-export').onclick=()=>exportCuts(schedule);
  const pdf=root.querySelector('.cl-pdf');
  if(pdf)pdf.onclick=exportCutsPdf;
  for(const button of root.querySelectorAll('[data-sheets]'))button.onclick=()=>{
   const index=button.dataset.sheets,wallId=wall.surfaces[index].id,scroll=dialog.scrollTop,chosen=picker.value;
   showWallCutSheets({state,layout,showDialog,wallId});
   const back=document.createElement('button');
   back.textContent='Back to cut list';
   back.onclick=()=>render(filter,chosen,scroll,index);
   document.getElementById('wallCutSheetView').prepend(back);
   dialog.scrollTop=0;back.focus();
  };
  applySection(filter);applyWall(wallIndex);
  dialog.scrollTop=position;
  if(returnTo!=null)root.querySelector('[data-sheets="'+returnTo+'"]').focus({preventScroll:true});
 }
 render();
}
