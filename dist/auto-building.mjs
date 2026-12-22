// This path accepts only displayed sheets. No model attachments, project
// identifiers, saved geometry, file hashes or network services are consulted.
import {analyzeDwg} from './dwg-geometry.mjs';
import {analyzeRevit} from './revit-project.mjs';
import {isPlannerReport} from './report.mjs';
import {readWallFinishes} from './auto-finishes.mjs';
import {recognizePlan} from './plan-recognition.mjs';
import {readEnvelope} from './auto-envelope.mjs';
import {detectRoofLayout} from './auto-roofs.mjs';
import {detectOpenings} from './auto-openings.mjs';
import {detectElevations} from './auto-elevations.mjs';
import {buildPlanProject} from './plan-building.mjs';
import {createProjectState} from './project.mjs';
import {getWalls,validateOpening} from './walls.mjs';
import {readMetalDraft} from './metal-building.mjs';
import {readNetworkDraft} from './network-building.mjs';

const sides=['South','East','North','West'];
const unique=items=>[...new Set(items.filter(Boolean))];
const center={lat:0,lng:0};
function missing(v){
  const required={width:'width',depth:'depth',wallHeight:'low wall height',roofType:'roof shape',pitch:'roof pitch'};
  if(v.roofType==='gable')required.ridge='ridge direction';
  if(v.roofType==='shed')required.downslope='low side';
  return Object.keys(required).filter(k=>v[k]==null||v[k]==='').map(k=>required[k]);
}

function checkOpenings(shell,candidates,issues){
  const walls=getWalls(shell),rows=[],placed=[];
  let incomplete=0,rejected=0;
  for(const original of candidates){
    const row={...original};
    if(!row.side&&row.offset==='')continue; // A schedule entry is not an installed opening.
    const wall=walls[sides.indexOf(row.side)];
    if(row.sill===''&&['Door','Garage door'].includes(row.kind)){
      row.sill=0;row.source+=' · Assumed floor-level threshold.';
    }
    if(!wall||![row.width,row.height,row.sill,row.offset].every(Number.isFinite)){incomplete++;continue;}
    if(rows.some(other=>row.side===other.side&&['width','offset','height','sill','endHeight'].every(k=>
      row[k]===other[k]||Math.abs(row[k]-other[k])<.04)))continue;
    const opening={...row,wallId:wall.id};
    try{validateOpening(wall,opening,placed);}
    catch{rejected++;continue;}
    if(rows.length===200){rejected++;continue;}
    placed.push(opening);rows.push(row);
  }
  if(incomplete)issues.push(incomplete+' opening labels had incomplete positions or sizes. Check the elevations.');
  if(rejected)issues.push(rejected+' possible openings overlapped or fell outside the walls and were left out.');
  if(!rows.length)issues.push('No installed openings could be placed. Check the elevation sheets before using wall quantities.');
  return rows;
}

export async function analyzeBlueprint(doc,filename,{signal,onProgress}={}){
  function step(msg){signal?.throwIfAborted();onProgress?.(msg);}
  if(doc.pages[0]?.revit){
    step('Validating native roof surfaces and hosted openings…');
    return analyzeRevit(doc.pages[0].revit,doc.pages[0].sourceFile||filename);
  }
  const host=doc.pages.find(p=>p.dwg);
  if(host&&doc.pages.length===1){
    filename=host.sourceFile||filename;
    step('Checking 3D roof faces, exterior walls and drawing links…');
    const native=analyzeDwg(host,recognizePlan(doc.pages),filename);
    if(native)return native;
  }
  step('Reading dimensions and elevation labels…');
  if(doc.pages.some(page=>isPlannerReport(page.lines||[])))
    throw Error('Select the original blueprint set. Use Open project or plans for a planner report.');
  // Multiple ratios can belong to different closed, arrow-marked roof faces.
  // Require supporting wall registration and elevation evidence before using them.
  let networkError=false,returns;
  try{
    const mixed=await readMetalDraft(doc,filename,step);
    signal?.throwIfAborted();
    if(mixed)return mixed;
    const draft=await readNetworkDraft(doc,filename,step);
    signal?.throwIfAborted();
    if(draft)return draft;
  }catch{signal?.throwIfAborted();networkError=true;}
  const scan=recognizePlan(doc.pages);
  const {values:v,sources}=scan;
  const issues=[],notes=scan.notes.slice();
  const fallback=reason=>({...scan,ready:null,newProject:true,notes:unique([reason,...issues,...notes]),reason});
  if(networkError)return fallback('The roof network could not be validated. Review the elevations and exterior walls.');
  const absorb=other=>{
    for(const [key,val] of Object.entries(other.values)){
      if(v[key]!=null&&v[key]!==val)scan.conflict=true;
      else if(v[key]==null){v[key]=val;sources[key]=other.sources?.[key];}
    }
    notes.push(...other.notes);
  };
  if(doc.paths){
    step('Measuring floor outlines, roof edges and ridges…');
    try{
      const envelope=await readEnvelope(doc,v,scan.frontSide);
      absorb(envelope);
      returns=envelope.returns;
      if(envelope.conflict)scan.conflict=true;
    }catch{issues.push('Some drawn outlines could not be measured. Check the printed dimensions.');}
  }
  if(v.roofType==='flat'&&v.pitch==null)v.pitch=0;
  let raster;
  if(missing(v).length&&scan.elevations.length>=4&&doc.renderPage){
    step('Comparing the four elevation views at drawing scale…');
    try{
      raster=await detectElevations(doc);
      absorb(raster);
    }catch{issues.push('The rendered elevations could not be calibrated. Check their scale and dimensions.');}
  }
  signal?.throwIfAborted();
  if(scan.conflict)return fallback('The sheets disagree. Check the conflicting measurements before building.');
  if(missing(v).length)return fallback('The planner needs '+missing(v).join(', ')+'. Check the highlighted fields against the sheets.');
  const hipAxis=v.width>v.depth?'EW':v.depth>v.width?'NS':null;
  if((v.roofType!=='gable'&&v.ridge&&!(v.roofType==='hip'&&v.ridge===hipAxis))||
     (v.roofType!=='shed'&&v.downslope))
    return fallback('The ridge and low-side labels need review. Check the roof shape and direction.');
  const name=filename.replace(/\.[^.]+$/,'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,46)||'Imported building';
  const review={newProject:true,automatic:true,fileName:filename,name,width:v.width,depth:v.depth,wallHeight:v.wallHeight,
    pitch:v.pitch,roof:v.roofType,ridge:v.ridge,downslope:v.downslope,openings:[]};
  const dimensions={...v,frontSide:scan.frontSide};
  if(v.roofType==='shed'){
    step('Checking for lower roofs, eave heights and supports…');
    try{
      const lower=await detectRoofLayout(doc,dimensions);
      notes.push(...lower.notes);
      if(lower.shedLayout){
        if(v.overhang!=null&&Math.abs(v.overhang-lower.shedLayout.overhang)>.08)
          return fallback('Printed and drawn overhangs differ. Check the roof dimensions.');
        scan.shedLayout=review.shedLayout=lower.shedLayout;
      }
      if(!lower.complete)issues.push('Check the roof projections and supports. Only confirmed lower roofs were added.');
    }catch{issues.push('Check attached roofs and support locations. They could not be measured.');}
  }
  if(!review.shedLayout){
    if(v.overhang!=null)review.roofLayout={overhang:v.overhang,canopies:[]};
    else issues.push('Overhangs were unclear. The roof ends at the wall line in this draft.');
  }
  if(returns&&v.roofType==='gable'&&returns.ridge===v.ridge&&review.roofLayout&&v.pitch>0){
    review.returns=returns.faces;
    for(const [i,f] of returns.faces.entries())notes.unshift('Sheet '+returns.number+' · Return '+(i+1)+' · '+f.side+
      ' · '+Number((f.depth*12).toFixed(1))+' in run. Pitch and eave estimated from matching gable miter. Check exposure and flashing.');
  }
  step('Fitting doors and windows to the exterior walls…');
  let frames=raster?.values?.width?raster:null;
  if(!frames){
    try{frames=await detectOpenings(doc,dimensions);notes.push(...frames.notes);}
    catch{issues.push('The elevation linework could not be read. Check all opening positions.');}
  }
  signal?.throwIfAborted();
  if(raster?.values?.width)issues.unshift('Scaled estimate. Check the building length and any changes marked on the elevations.');
  const candidates=[...scan.openings,...(frames?.openings||[])];
  try{
    const baseline=createProjectState();
    const shell=buildPlanProject(baseline,review,center);
    review.openings=checkOpenings(shell,candidates,issues);
    if(!frames?.complete&&review.openings.length)issues.push('Check all four walls for omitted or repeated openings.');
    step('Checking the wall finishes on the elevations…');
    const materials=await readWallFinishes(doc,buildPlanProject(baseline,review,center),frames?.views,scan.frontSide);
    review.finishes=materials.finishes;
    const count=shell.faces.length;
    const summary='Automatic draft · '+count+' roof plane'+(count===1?'':'s')+' · 4 walls · '+review.openings.length+' opening'+(review.openings.length===1?'':'s');
    const display=value=>Number(value.toFixed(3));
    const geometry=display(v.width)+' × '+display(v.depth)+' ft · '+display(v.wallHeight)+' ft low wall · '+v.roofType+' roof · '+display(v.pitch)+'/12'+
      (v.ridge?' · '+v.ridge+' ridge':v.downslope?' · drains '+v.downslope:'');
    const layout=review.shedLayout||review.roofLayout;
    const extensions=layout?.canopies.map(c=>c.name+' · '+(c.end-c.start)+' × '+c.projection+' ft · '+c.pitch+'/12 · '+c.eave+' ft eave · '+(c.posts?.length||0)+' posts')||[];
    review.notes=unique([summary,issues[0]||'Verify the measurements against the original sheets before ordering.',geometry,
      ...materials.notes,...issues,layout&&'Main roof overhang · '+display(layout.overhang)+' ft',...extensions,
      'Draft defaults are 16-inch Versa-Span roofing and 16-inch Polar White Board and Batten siding. Confirm materials, gauge and coverage against the specifications.',
      ...Object.values(sources),...notes]).slice(0,60);
    buildPlanProject(baseline,review,center);
    return {...scan,openings:review.openings,ready:review,notes:review.notes};
  }catch(err){
    return fallback('Check the proposed geometry. '+err.message);
  }
}
