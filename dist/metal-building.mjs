// Mixed warehouse/office sets. Measurements come from the drawing reader.
// The installed panel choices are editable estimating defaults, not dimensions
// inferred from the name of the PDF or from the architectural notes.
import {readMetalEnvelope} from './metal-envelope.mjs';
import {readMetalDoors} from './metal-doors.mjs';
import {readMetalWindows} from './metal-windows.mjs';
import {FT,project,unproject} from './geometry.mjs';
import {getWalls,validateOpening} from './walls.mjs';
import {createProjectState,parseProject} from './project.mjs';
import {getPanelProfile} from './panel-catalog.mjs';

const dec=v=>Number(v.toFixed(3));
const text=v=>String(v||'').replace(/[\x00-\x1f\x7f]/g,' ').trim();
function titleBlock(page,filename) {
 const labels=page.lines.filter(l=>l.axis==='x'&&l.x>.85*page.width&&l.y>.55*page.height);
 const town=labels.findLast(l=>/,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?$/i.test(l.text));
 const above=l=>labels.filter(v=>v.y<l.y&&Math.abs(v.x-l.x)<Math.max(6,l.height)).at(-1);
 const street=town&&above(town),name=street&&above(street);
 const hasStreet=street&&/^\d+\s+\D/i.test(street.text)&&town.y-street.y<3*town.height;
 const title=hasStreet&&name&&name.height>street.height&&/^[A-Z][A-Z0-9 &.'-]{2,59}$/i.test(name.text)?name.text:null;
 return {name:text(title||filename.replace(/\.[^.]+$/,'')).slice(0,60)||'Warehouse and office',
  address:hasStreet?text(street.text+', '+town.text).slice(0,150):''};
}

// Drawing stations use the northwest corner as zero. The ordered footprint
// runs west on the north face and east on the south face. Split the west wall
// at the actual ridge so its gable cuts follow both pitches.
function locateOpening(row,e){
 const {start:x,width:w,height,sill=0,kind,mark,side}=row;
 if(![x,w,height,sill].every(Number.isFinite)||w<=0||height<=0||x<0)return null;
 const office=x>=e.shop-1e-6;
 let edge,offset;
 if(side==='North'){edge=office?7:0;offset=(office?e.width:e.shop)-x-w;}
 if(side==='West'){edge=x<e.ridgeY?1:2;offset=x-(edge===1?0:e.ridgeY);}
 if(side==='South'){edge=office?5:3;offset=x-(office?e.shop:0);}
 if(side==='Return'){edge=4;offset=e.depth-x-w;}
 if(side==='East'){edge=6;offset=e.officeDepth-x-w;}
 if(!Number.isFinite(offset)||offset<-.000001)return null;
 return {edge,offset:Math.max(0,offset),width:w,height,sill,kind,
   source:side+' · '+(text(mark)||kind)+' · '+dec(x)+' ft from '+(['South','North'].includes(side)?'west':'north')+' datum'};
}

function modelFaces(e,point,id){
 const {width:w,depth:d,shop:s,officeDepth:o,ridgeY:r,pitch:k,northEave:n,southEave:b,peak,projection:p,upper:u}=e;
 const faces=[],walls=[];
 function roof(name,xy,bearing,pitch,eave,edges,covering,porch=false){
  faces.push({id:id(),name,points:xy.map(point),bearing,pitch,eave,type:porch?'Porch':'Main roof',
    edges:edges||xy.map(()=>'Unlabeled'),...(covering?{covering,independent:true}:{})});
 }
 function fascia(name,a,b,top,base,endBase=base){
  if(top<=Math.max(base,endBase)&&base===endBase)return;
  walls.push({id:id(),name,a:point(a),b:point(b),height:top,baseHeight:base,endBaseHeight:endBase});
 }
 roof('Warehouse north',[[0,r],[s,r],[s,0],[0,0]],0,k,n,['Ridge','Flashing','Eave','Rake']);
 const border=[[0,d]],edges=['Eave'];
 if(p){
  const end=p.x+p.length;
  if(!(p.x>0&&p.length>0&&end<s&&p.depth>0&&p.depth<d))throw Error('Check the south roof extension.');
  border.push([p.x,d],[p.x,d+p.depth],[end,d+p.depth],[end,d]);
  edges.push('Rake','Eave','Rake','Eave');
 }
 border.push([s,d],[s,o],[s,r],[0,r]);
 edges.push('Rake','Flashing','Ridge','Rake');
 roof('Warehouse south'+(p?' and projection':''),border,180,k,b-(p?.depth||0)*k/12,edges);
 const officeEave=peak-(o-r)*k/12;
 roof('Office north · membrane',[[s,r],[w,r],[w,0],[s,0]],0,k,n,null,'membrane');
 roof('Office south · membrane',[[s,o],[w,o],[w,r],[s,r]],180,k,officeEave,null,'membrane');
 fascia('Transition parapet / North',[s,0],[s,r],e.parapet,n,peak);
 fascia('Transition parapet / South',[s,r],[s,o],e.parapet,peak,officeEave);
 if(u){
  const x=w-u.north,h=u.height,l=h-u.thickness,y=u.east,t=u.depth;
  if(!(x>=s&&x<w&&y>0&&y<=o&&t>0&&l>0&&h<=e.parapet))throw Error('Check the upper canopy returns.');
  roof('Upper entry canopy · membrane',[[x,0],[w,0],[w,y],[w+t,y],[w+t,-t],[x,-t]],0,0,h,null,'membrane',true);
  fascia('Canopy edge / North',[w+t,-t],[x,-t],h,l);
  fascia('Canopy edge / East',[w+t,y],[w+t,-t],h,l);
  fascia('Canopy return / West',[x,-t],[x,0],h,l);
  fascia('Canopy return / South',[w,y],[w+t,y],h,l);
 }
 for(const a of e.lower||[]){
  const north=a.side==='North',f=a.start,g=f+a.length,t=a.depth;
  if(!['North','East'].includes(a.side)||!(g>f&&t>0&&f>=(north?s:0)&&g<=(north?w:o)))throw Error('Check the lower canopy extent.');
  const xy=north?[[f,0],[g,0],[g,-t],[f,-t]]:[[w,g],[w+t,g],[w+t,f],[w,f]];
  roof(a.side+' entry · painted deck',xy,north?0:90,a.pitch,a.height,null,'deck',true);
  fascia('Lower canopy edge / '+a.side,xy[north?2:1],xy[north?3:2],a.height,a.height-a.thickness);
 }
 return {faces,walls};
}

export function buildMetalProject(base,review,newId=()=>crypto.randomUUID()){
 if(!review.newProject||base.faces.length||base.walls?.length||base.building||base.outlines.length)
  throw Error('Open the warehouse draft as a new project.');
 const e=review.metal,origin={lat:0,lng:0};
 const {width:w,depth:d,shop:s,officeDepth:o,ridgeY:r}=e;
 if(!(w>s&&s>4&&w<1500&&d>o&&d<1500&&o>r&&r>0&&e.pitch>0&&e.pitch<=12&&
    e.parapet>=e.peak&&e.base>=0&&e.base<Math.min(e.northEave,e.southEave))||
    Math.abs(e.peak-e.northEave-r*e.pitch/12)>.09||Math.abs(e.peak-e.southEave-(d-r)*e.pitch/12)>.09)
  throw Error('Check roof levels, the office return and the main slope.');
 const point=([x,y])=>unproject({x:(x-w/2)*FT,y:(d/2-y)*FT},origin);
 const {faces,walls}=modelFaces(e,point,newId);
 const partId=newId(),wallId=i=>partId+':'+i;
 const names=['Warehouse / North','Warehouse / West - north slope','Warehouse / West - south slope',
  'Warehouse / South','Warehouse / East return','Office / South','Office / East','Office / North'];
 const part={id:partId,name:review.name,wallHeight:e.parapet,wallNames:names,
  footprint:[[s,0],[0,0],[0,r],[0,d],[s,d],[s,o],[w,o],[w,0]].map(point),
  // The shop walls follow the metal planes. Office walls end at the parapet.
  roofFaceIds:faces.filter(f=>!f.covering).map(f=>f.id),porchWalls:[5,6,7],
  planSource:{file:review.fileName,notes:review.notes.slice(0,60),openings:[]}};
 if(e.projection&&e.projection.status!=='printed'){
  part.planSource.southProjection={faceId:faces[1].id,depth:e.projection.depth,confirmed:false};
 }
 const office=[5,6,7].map(i=>({wallId:wallId(i),profileId:'smoothwall-1-5',width:12,
   panStyle:'flat',gauge:'24 ga',color:'#788990',colorName:'Zinc gray (study)'}));
 const roof=getPanelProfile('ms-200','roof');
 const model={...base,origin,faces,walls,address:review.address,building:{kind:'multi-gable',parts:[part]},
  settings:{...base.settings,profileId:roof.id,width:18,maxLength:roof.maxLength,panStyle:'flat',
    allowance:0,groupPanelLengths:false,color:'#516571'},
  materials:{...base.materials,panelType:roof.name,gauge:'24 ga',colorName:'Slate gray (study)'},
  trim:{...base.trim,ridgeCap:true,eave:true,rake:true,casing:false,fascia:false,stockLength:10,lapInches:2,color:'#384a54'},
  wallPanels:{profileId:'board-batten',width:16,maxLength:35,allowance:0,show:true,gauge:'24 ga',panStyle:'light-striated',
    color:'#d4d8d2',colorName:'Light gray (study)',overrides:[...office,...walls.map(v=>({wallId:v.id,reference:true}))]},
  wallFinishes:e.base?[0,1,2,3,4].map(i=>({wallId:wallId(i),material:'masonry',height:e.base})):[],
  quote:{...base.quote,projectName:review.name,notes:review.quoteNotes||''},
  ui:{...base.ui,showPanels:true,step:5,view:'three',selectedFaceId:faces[0].id},wallOpenings:[]};
 const bounds=getWalls(model);
 if(bounds.slice(0,5).some(row=>!row.profile?.segments.length||row.profile.needsReview))
   throw Error('The metal roof and wall lines do not meet.');
 for(const row of review.openings){
  if(!Number.isInteger(row.edge)||!names[row.edge])throw Error('Invalid exterior opening position.');
  const op={id:newId(),wallId:wallId(row.edge),kind:row.kind,offset:row.offset,width:row.width,height:row.height,sill:row.sill};
  validateOpening(bounds[row.edge],op,model.wallOpenings);
  model.wallOpenings.push(op);
  part.planSource.openings.push({id:op.id,detail:row.source});
 }
 return parseProject(model);
}

// A supplier-deferred overhang can be updated without re-importing the
// drawing. Keep the ridge, adjacent eaves, horizontal offsets and pitch fixed.
// Do not reshape a plane that the user has subsequently redrawn.
function roofReturn(state,part){
 const record=part?.planSource?.southProjection;
 if(!record||!part.roofFaceIds?.includes(record.faceId))return null;
 const face=state.faces.find(f=>f.id===record.faceId);
 if(!face||face.bearing!==180||face.covering||face.points.length!==9||face.pitch<=0||
    face.edges.slice(0,5).join()!=='Eave,Rake,Eave,Rake,Eave'||face.edges[7]!=='Ridge')return null;
 const pts=face.points.map(p=>project(p,state.origin));
 const [a,b,c,d,e,f,j,g,h]=pts;
 const same=(v,w)=>Math.abs(v-w)<.0001;
 if(![b,e,f].every(p=>same(p.y,a.y))||!same(b.x,c.x)||!same(d.x,e.x)||!same(c.y,d.y)||
    !same(f.x,j.x)||!same(f.x,g.x)||!same(g.y,h.y)||!same(h.x,a.x)||!(a.x<b.x&&b.x<e.x&&e.x<f.x&&g.y>a.y)||
    Math.abs((b.y-c.y)/FT-record.depth)>.001)return null;
 return {pts,face,record};
}
export function canSetSouthDepth(state,part){
 return Boolean(roofReturn(state,part));
}
export function setSouthDepth(source,partId,depth){
 const state=parseProject(source);
 const part=state.building?.parts?.find(p=>p.id===partId);
 const match=roofReturn(state,part);
 if(!match)throw Error('The projection was edited. Check the roof shape in Plan.');
 const {pts,face,record}=match;
 const wallDepth=(pts[7].y-pts[0].y)/FT;
 const eave=face.eave+(record.depth-depth)*face.pitch/12;
 if(!Number.isFinite(depth)||depth<.01||depth>=wallDepth||eave<0)
   throw Error('Enter a positive depth shorter than the roof run from the ridge to the wall.');
 const notes=part.planSource.notes;
 const i=notes.findIndex((s,j)=>j>2&&s.startsWith('South projection depth '));
 if(i<0)throw Error('Missing roof dimension reference.');
 const previous=notes[i],warning=notes[1];
 for(const k of [2,3])face.points[k]=unproject({x:pts[k].x,y:pts[1].y-depth*FT},state.origin);
 face.eave=eave;
 record.depth=depth;record.confirmed=true;
 const inches=Number((depth*12).toFixed(4)),ft=Math.floor(inches/12);
 const size=ft+"'"+(inches%12?'-'+Number((inches%12).toFixed(4))+'"':'');
 notes[i]='South projection depth '+size+' from user-entered supplier dimensions.';
 notes[1]='South depth updated to '+size+'. Check canopy framing, openings and long roof runs.';
 const quote=state.quote.notes;
 state.quote.notes=quote.replace(previous,notes[i]).replace(warning,notes[1]);
 if(!quote.includes(previous))state.quote.notes=(notes[i]+' '+state.quote.notes).slice(0,5000);
 const next=parseProject(state);
 if(!canSetSouthDepth(next,next.building.parts.find(p=>p.id===partId)))throw Error('Check projection geometry.');
 return next;
}

export async function readMetalDraft(doc,filename,step=()=>{}){
 const env=await readMetalEnvelope(doc);
 if(!env)return null;
 const {width,depth,shop,officeDepth,ridgeY,parapet,pitch,sheets,base}=env;
 const floor=doc.pages.find(p=>p.number===sheets.floor);
 const {name,address}=titleBlock(floor,filename);
 step('Matching scheduled doors to exterior wall symbols…');
 const doors=await readMetalDoors(doc,env);
 step('Measuring windows, storefronts and wood infill from elevations…');
 const glazing=await readMetalWindows(doc,env,doors);
 const review={width,depth,name,address,wallHeight:parapet,roof:'mixed',metal:env,
  automatic:true,newProject:true,fileName:filename,notes:[],openings:[]};
 const draft=buildMetalProject(createProjectState(),review);
 const walls=getWalls(draft),placed=[];
 const skipped=[];
 for(const raw of [...doors,...glazing]){
  const row=locateOpening(raw,env);
  if(!row||placed.length>=200){skipped.push(text(raw.mark));continue;}
  const wall=walls[row.edge];
  try{validateOpening(wall,row,placed);}
  catch{skipped.push(text(raw.mark));continue;}
  placed.push({...row,wallId:wall.id});review.openings.push(row);
 }
 step('Checking roof levels, siding profiles and metal exclusions…');
 const count=kind=>placed.filter(o=>o.kind===kind).length;
 const unresolved=env.notes.filter(n=>/needs? review|could not/.test(n));
 if(!doors.length)unresolved.push('No exterior doors could be matched to the schedule.');
 if(!count('Window'))unresolved.push('No glazed openings could be confirmed on the elevations.');
 if(skipped.length)unresolved.push(skipped.length+' opening candidates omitted. Check the marked positions and sizes.');
 const pending=env.projection&&env.projection.status!=='printed';
 const caution=pending?'South projection about '+dec(env.projection.depth)+' ft deep. '+(env.projection.status==='manufacturer'?'Confirm with the building manufacturer.':'Check the roof dimensions.')+' Review long roof runs.':
  unresolved[0]||'Check rough openings, canopy framing and long roof runs before ordering.';
 const source='Floor sheet '+sheets.floor+' · roof sheet '+sheets.roof+' · elevation sheet '+sheets.elevation;
 const fmt=n=>Number.isInteger(n)?n+'′':Math.floor(n)+'′ '+Number(((n%1)*12).toFixed(3))+'″';
 const fitted=env.lower.filter(d=>d.dimensioned).map(d=>d.side+' '+fmt(d.length)+' × '+fmt(d.depth));
 if(env.upper?.ceilingSheet)fitted.push('Upper L '+fmt(env.upper.depth)+' deep');
 const panels='Editable defaults · 18″ MS200 on warehouse roof, 16″ Board and Batten on warehouse walls and 12″ × 1½″ SmoothWall on office walls. Confirm gauges, pan finishes and colors.';
 const trim='Trim estimate covers ridge, rake and eave only. Allow separately for parapet caps, drainage, canopy fascia, fins, casings, soffits and flashings.';
 const blank='Lengths are continuous roof runs. Review runs above the panel limit for field forming or approved end laps. No splices or end allowances included.';
 review.notes=[...new Set([
  'Automatic draft · '+draft.faces.length+' roof planes · '+count('Window')+' windows · '+count('Door')+' doors · '+count('Garage door')+' garage doors',
  caution,
  'Warehouse '+shop+' × '+depth+' ft · office '+dec(width-shop)+' × '+officeDepth+' ft · main pitch '+pitch+'/12',
  ...(fitted.length?['Canopies · '+fitted.join(' · ')]:[]),
  source,panels,blank,trim,
  'Ridge '+dec(ridgeY)+' ft from north. Office parapet '+dec(parapet)+' ft. Membrane and deck surfaces excluded from metal roofing.',
  ...(base?['Masonry starts at grade and extends '+Math.round(base*12)+' inches on the warehouse.']:[]),
  ...env.notes,...unresolved,...skipped.map(mark=>'Review omitted opening '+mark)
 ])].slice(0,60);
 review.quoteNotes=['Preliminary estimate. Verify at the site. '+source+'. '+review.notes[2]+'.',caution,
  ...env.notes,panels,blank,trim].join(' ').slice(0,4500);
 buildMetalProject(createProjectState(),review);
 return {ready:review,newProject:true,notes:review.notes,openings:review.openings,
   values:{width,depth,wallHeight:parapet,roofType:'mixed',pitch}};
}
