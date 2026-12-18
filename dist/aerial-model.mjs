import {EDGE_TYPES,PROJECT_VERSION,parseProject} from './project.mjs';
import {FT,planeData} from './geometry.mjs';
import {getWalls} from './walls.mjs';

const coordinate=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
function ring(points){
 if(!Array.isArray(points)||points.length<3||points.length>300||!points.every(coordinate)){
  throw Error('Check the corners of the aerial outline and roof planes.');
 }
 return points;
}

// The outline is an editable reference. The part owns the wall footprint,
// which can differ from that guide when the roof has an overhang.
export function buildAerialModel(base,draft,newId=()=>crypto.randomUUID()){
 if(!base||base.faces?.length||base.building?.parts?.length||base.building?.footprint||
    base.walls?.length||base.wallOpenings?.length||base.wallFinishes?.length){
  throw Error('Start with a blank project to keep existing roofs and walls intact.');
 }
 if(!coordinate(draft?.origin)||!Number.isFinite(draft.wallHeight)||draft.wallHeight<=0){
  throw Error('Check the aerial location and wall height.');
 }
 if(!Array.isArray(draft.faces)||!draft.faces.length||draft.faces.length>64){
  throw Error('An aerial building needs 1 to 64 linked roof planes.');
 }
 const footprint=ring(draft.footprint);
 const used=new Set((base.outlines||[]).map(o=>o.id));
 function id(){
  const key=newId();
  if(typeof key!=='string'||!key||key.length>100||key!==key.trim()||/[\u0000-\u001f\u007f]/.test(key)||used.has(key)){
   throw Error('Could not assign unique aerial model identifiers.');
  }
  used.add(key);
  return key;
 }
 const outlines=base.outlines?.length?base.outlines:[{id:id(),name:'Aerial outline',points:footprint}];
 const faces=draft.faces.map((f,i)=>{
  const points=ring(f?.points);
  if(!Array.isArray(f.edges)||f.edges.length!==points.length||!f.edges.every(edge=>EDGE_TYPES.includes(edge))){
   throw Error('Check the edge labels on roof plane '+(i+1)+'.');
  }
  if(![f.pitch,f.eave,f.bearing].every(Number.isFinite)||f.bearing<0||f.bearing>360){
   throw Error('Check the pitch, eave and direction of roof plane '+(i+1)+'.');
  }
  // The native editor stops at 359°. Only round within the last degree.
  const bearing=f.bearing>359?Math.round(f.bearing)%360:f.bearing;
  return {id:id(),name:f.name||'Aerial roof '+(i+1),type:'Main roof',points,edges:f.edges,
   eave:f.eave,pitch:f.pitch,bearing};
 });
 // Linked planes drive gables, stepped wall tops, openings and siding cuts
 // from the same geometry, including after pitch or corner edits.
 const part={id:id(),name:'Aerial building',footprint,wallHeight:draft.wallHeight,
  stepped:true,roofFaceIds:faces.map(f=>f.id)};
 const notes=[base.quote?.notes,'Aerial estimate · '+(outlines[0].name||'Mapped outline')+'.',
  draft.note,'Verify roof edges, pitches, overhangs, wall heights and openings on site before ordering.']
  .filter(Boolean).join(' ');
 if(notes.length>5000)throw Error('Shorten the project notes to leave room for the aerial estimate.');
 const model=parseProject({...base,version:PROJECT_VERSION,origin:draft.origin,outlines,faces,
  building:{kind:'multi-gable',parts:[part]},quote:{...base.quote,notes},
  ui:{step:3,view:'three',selectedFaceId:faces[0].id,showPanels:base.ui?.showPanels}});

 // Match the native strip limits. An oversize blank is valid and will be
 // flagged in the takeoff. A plane too wide to lay out would return no cuts.
 for(const face of model.faces){
  const xs=planeData(face,model.origin).uv.map(p=>p.x);
  if(Math.ceil((Math.max(...xs)-Math.min(...xs)-1e-8)/(model.settings.width/12*FT))>3000){
   throw Error('The aerial model exceeds the panel limit on a roof plane.');
  }
 }
 for(const wall of getWalls(model)){
  if(Math.ceil(wall.widthFeet/(model.wallPanels.width/12)-1e-7)>12000){
   throw Error('The aerial model exceeds the panel limit on a wall.');
  }
 }
 return model;
}
