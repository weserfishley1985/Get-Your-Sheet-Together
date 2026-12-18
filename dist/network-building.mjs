import {readWallFinishes} from './auto-finishes.mjs';
import {readSteppedWalls} from './stepped-walls.mjs';
import {readSteppedOpenings} from './stepped-openings.mjs';
import {readRoofNetwork} from './roof-network.mjs';
import {alignRoof,buildingLevels,solveElevations,describeRegistration} from './roof-registration.mjs';
import {coversStation} from './porch-posts.mjs';
import {createProjectState,parseProject,PROJECT_VERSION} from './project.mjs';
import {FT,unproject} from './geometry.mjs';
import {getWalls,validateOpening} from './walls.mjs';

const bearings={South:180,East:90,North:0,West:270};
const unique=rows=>[...new Set(rows)];
const dec=n=>Number(n.toFixed(3));
const feet=n=>Math.floor(Math.round(n*12)/12)+'′ '+Math.round(n*12)%12+'″';

function placeSupports(posts,planes){
 let count=0;
 for(const post of posts){
  const {x,y,size}=post;
  const seats=[];
  for(const face of planes){
   if(face.returnHost!=null||!coversStation(face.points,x,y))continue;
   const xs=face.points.map(p=>p.x),ys=face.points.map(p=>p.y);
   const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
   const run={North:t-y,East:r-x,West:x-l,South:y-b}[face.side];
   seats.push({face,z:face.eave+run*face.pitch/12,u:(x-l)/(r-l),v:(y-b)/(t-b)});
  }
  // At overlapping porches a support rises to the lower of the two roofs.
  const seat=seats.sort((a,b)=>a.z-b.z)[0];
  if(!seat||seat.u<0||seat.u>1||seat.v<0||seat.v>1)continue;
  const {face,u,v}=seat;
  (face.posts??=[]).push({u,v,size});
  count++;
 }
 return count;
}

export function buildNetworkProject(base,review,center,newId){
 const {footprint,planes}=review.network;
 if(!review.newProject||base.faces.length||base.building||base.walls?.length||base.outlines.length)
   throw Error('Build a multi-pitch draft in a new project.');
 if(planes.length>64||planes.length<3||footprint.length>72||footprint.length<6||
    review.openings.length>200||!(review.width>=4&&review.width<=500&&review.depth>=4&&review.depth<=500))
   throw Error('Check the traced walls, roof planes and drawing scale.');
 const origin={lat:center.lat,lng:center.lng};
 const locate=p=>unproject({x:(p.x-review.width/2)*FT,y:(p.y-review.depth/2)*FT},origin);
 const id=newId(),openings=review.openings.map(row=>{
  if(!Number.isInteger(row.wallIndex)||!footprint[row.wallIndex]||!['Door','Garage door','Window'].includes(row.kind))
   throw Error('Check the opening schedule and exterior wall numbers.');
  return {id:newId(),wallId:id+':'+row.wallIndex,kind:row.kind,width:row.width,height:row.height,offset:row.offset,sill:row.sill};
 });
 const faces=planes.map((plane,i)=>({
   id:newId(),name:(plane.returnHost!=null?'Return ':plane.independent?'Porch ':'Roof ')+(i+1)+' · '+plane.side+' · '+plane.pitch+'/12',
   type:plane.independent?'Porch':'Main roof',pitch:plane.pitch,bearing:bearings[plane.side],eave:plane.eave,
   points:plane.points.map(locate),edges:plane.edges,independent:plane.returnHost!=null||plane.independent,
   ...(plane.posts?.length?{posts:plane.posts,postBasis:'bounds'}:{})
 }));
 const part={id,name:review.name,wallHeight:review.wallHeight,footprint:footprint.map(locate),stepped:true,
   roofFaceIds:faces.filter(face=>!face.independent).map(face=>face.id),
   planSource:{file:review.fileName,notes:review.notes,openings:openings.map((o,i)=>({id:o.id,detail:review.openings[i].source}))}};
 return parseProject({...base,origin,faces,version:PROJECT_VERSION,wallOpenings:openings,
   wallFinishes:(review.finishes||[]).map(f=>({wallId:id+':'+f.wallIndex,material:'masonry',height:f.height})),
   building:{kind:'multi-gable',parts:[part]}});
}

export async function readNetworkDraft(doc,filename,step){
 if(!doc.paths)return null;
 const levels=buildingLevels(doc.pages);
 if(!levels)return null;
 step('Tracing individual roof outlines and their slope arrows…');
 const roof=await readRoofNetwork(doc);
 if(!roof||roof.planes.length<3)return null;
 step('Matching the roof drawing to the exterior wall corners…');
 const shell=await readSteppedWalls(doc);
 if(!shell)return null;
 const shift=alignRoof(shell,roof,await doc.paths(roof.bounds.number));
 const solution=solveElevations(roof.planes,levels);
 if(!shift||!solution)return null;
 const planes=roof.planes.map((face,i)=>({...face,
   points:face.points.map(p=>({x:p.x-shift.x,y:p.y-shift.y})),
   independent:solution.lower.includes(i),eave:solution.eaves[i]
 }));
 const supports=placeSupports(shell.posts,planes);
 // Every lower roof must fall outside the enclosed building. A detached
 // plane through the center of a room is not evidence of a porch.
 if(planes.some(p=>p.independent&&p.points.every(q=>coversStation(shell.footprint,q.x,q.y))))return null;
 const name=filename.replace(/\.[^.]+$/,'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,46)||'Imported building';
 const {width,depth,footprint}=shell;
 const review={newProject:true,automatic:true,fileName:filename,name,width,depth,wallHeight:levels.wallHeight,
  roof:'multi-pitch',network:{planes,footprint},notes:[],openings:[]};
 const start=createProjectState(),origin={lat:0,lng:0};
 const baseline=buildNetworkProject(start,review,origin,()=>crypto.randomUUID());
 const walls=getWalls(baseline);
 if(walls.some(w=>!w.profile?.segments.length))return null;
 step('Checking floor openings against the schedules and exterior elevations…');
 const positions=await readSteppedOpenings(doc,shell);
 const placed=[],skipped=[];
 for(const row of positions.openings){
  const wall=walls[row.wallIndex];
  try{
   if(!wall)throw Error('wall');
   validateOpening(wall,row,placed);
   placed.push({...row,wallId:wall.id});
   review.openings.push(row);
  }catch{skipped.push(row.source);}
 }
 step('Matching stone, brick and siding to the exterior elevations…');
 const materials=await readWallFinishes(doc,buildNetworkProject(start,review,origin,()=>crypto.randomUUID()),positions.views);
 review.finishes=materials.finishes;
 step('Validating roof heights, supports and panel geometry…');
 const pitches=unique(planes.map(p=>p.pitch)).sort((a,b)=>a-b).map(n=>n+'/12').join(', ');
 const gaps=walls.filter(w=>w.profile.needsReview);
 const warning=skipped.length?skipped.length+' openings did not fit. Check the references.':
   !placed.length?'No exterior openings confirmed. Check the wall schedules.':
   'Check returns, finishes, porch heights and opening sizes before ordering.';
 review.notes=unique([
   'Automatic draft · '+planes.length+' roof planes · '+walls.length+' walls · '+placed.length+' openings',
   warning,
   width+' × '+depth+' ft wall bounds · '+feet(levels.highest)+' highest ridge · '+supports+' posts · '+pitches,
   ...roof.notes,...materials.notes,...shell.notes,...describeRegistration(levels,shift,shell,roof,solution),
   ...(supports!==shell.posts.length?['Only '+supports+' supports could be assigned to roof planes.']:[]),
   ...(gaps.length?['Check roof transitions over '+gaps.map(w=>w.name.split(' / ').at(-1)).join(', ')+'. Walls follow the first roof above each segment. Check the gable infill separately.']:[]),
   ...positions.notes,...skipped.map(source=>'Opening omitted · '+source),
   'Draft defaults are 16-inch Versa-Span and Polar White Board and Batten siding. Verify coverage, color, gauge and any masonry areas.',
   ...planes.map((p,i)=>(p.returnHost!=null?'Return ':'Roof ')+(i+1)+' · '+p.side+' · '+p.pitch+'/12 · '+dec(p.eave)+' ft low edge')
 ]).slice(0,60);
 buildNetworkProject(start,review,origin,()=>crypto.randomUUID());
 return {ready:review,newProject:true,notes:review.notes,openings:review.openings,values:{width,depth,wallHeight:levels.wallHeight,roofType:review.roof}};
}
