import {createProjectState,parseProject} from './project.mjs';
import {buildPlanProject} from './plan-building.mjs';
import {getPanelProfile} from './panel-catalog.mjs';
import {FT} from './geometry.mjs';

// Start from the entered dimensions. A photograph alone supplies neither
// scale nor geographic orientation. The front always runs SW to SE.
export function buildPhotoHouse({width,depth,wallHeight,pitch,roof,center},newId=()=>crypto.randomUUID()){
 if(!['hip','gable','front-gable','flat'].includes(roof))throw Error('Choose a roof shape for the photo estimate.');
 // A four-plane hip has a ridge as long as the difference between sides.
 // Exact squares meet at a point. Other edges must pass validPolygon's 3 cm minimum.
 if(roof==='hip'&&Number.isFinite(width)&&Number.isFinite(depth)&&width!==depth&&Math.abs(width-depth)*FT<.03){
  throw Error('The estimated hip ridge is shorter than 1.2 inches. Check the measurements. For a square house, enter equal width and depth.');
 }
 const ids=new Set();
 function id(){
  const key=newId();
  if(typeof key!=='string'||!key||key.length>100||key.trim()!==key||/[\u0000-\u001f\u007f]/.test(key)||ids.has(key)){
   throw Error('Could not assign distinct identifiers to the photo model.');
  }
  ids.add(key);
  return key;
 }
 const base=createProjectState();
 const top=getPanelProfile('versa-span-produced-in-salem','roof');
 const siding=getPanelProfile('board-batten','wall');
 Object.assign(base.settings,{profileId:top.id,width:16,panStyle:'striated',maxLength:top.maxLength});
 Object.assign(base.materials,{panelType:top.name,gauge:'24 ga'});
 base.wallPanels={profileId:siding.id,width:16,panStyle:'light-striated',maxLength:siding.maxLength,
  color:'#e8eade',colorName:'Polar White',allowance:0,show:true};
 base.quote.projectName='Photo house estimate';
 base.quote.notes='Photo estimate using unverified dimensions. Assumes right angles and no overhang. '+
  'The model faces south at the map center. East is the right side when viewed from the front. '+
  'Verify orientation, roof shape, pitch, dimensions and openings on site before ordering.';

 // The plan builder uses the native gable template and computes exact hip
 // intersections, preserving entered fractional feet and both ridge axes.
 const frontGable=roof==='front-gable';
 const model=buildPlanProject(base,{
  name:'Photo house',width,depth,wallHeight,pitch,openings:[],
  roof:frontGable?'gable':roof,ridge:frontGable?'NS':'EW'
 },center,id);
 const part=model.building.parts[0];
 part.stepped=true;
 model.outlines=[{id:id(),name:'Photo house footprint',points:structuredClone(part.footprint)}];
 if(roof==='flat')model.faces[0].edges.fill('Eave');
 Object.assign(model.ui,{step:5,view:'three',showPanels:true,selectedFaceId:model.faces[0].id});
 return parseProject(model);
}
