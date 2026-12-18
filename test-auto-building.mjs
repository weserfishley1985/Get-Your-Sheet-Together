import assert from 'node:assert/strict';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {FT,edgeSurfaceLength,summarize} from './dist/geometry.mjs';
import {getWalls} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

// Fabricated sheets in the displayed PDF coordinate frame. The importer
// receives only text locations and strokes. A variant changes one source
// of evidence at a time while keeping the project name unchanged.
const pt=(x,y)=>({x,y});
const label=(text,x=900,y=96,axis='x')=>({text,x:x-12,right:x+12,y:y+(axis==='y'?12:0),axis,height:8});
const box=(l,t,r,b)=>[pt(l,t),pt(r,t),pt(r,b),pt(l,b),pt(l,t)];
const feet=n=>Math.floor(n)+'′-'+Math.round((n%1)*12)+'″';
const page=(number,lines,strokes=[])=>({number,width:1728,height:1296,lines,strokes});
function blueprint(sheets){
  return {
    pages:sheets.map(({strokes,...p})=>p),
    paths:async number=>sheets.find(s=>s.number===number).strokes,
    modelAttachment:async()=>assert.fail('A fresh drawing must not require an attached model.')
  };
}
const analyze=(sheets,opts)=>analyzeBlueprint(blueprint(sheets),'New drawing.pdf',opts);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,actual+' differs from '+expected);
const width=53.5,depth=31.25;
function floor(w=width,d=depth){
  const a=157,b=132,x=a+9*w,y=b+9*d;
  return page(1,[
    label('GROUND FLOOR PLAN',350,600),label('1/8" = 1\'-0"',350,620),
    label(feet(w),(a+x)/2,b-31),label(feet(d),a-36,(b+y)/2,'y'),
    label('78′-0″',1350,520),label('12′-0″',600,890,'y')
  ],[box(17,17,1711,1279),box(a,b,x,y),box(a+33,b+30,a+120,b+150)]);
}
function roof(shape='EW',w=width,d=depth,extension=1.5){
  const scale=13.5,l=201,t=112,r=l+(w+2*extension)*scale,b=t+(d+2*extension)*scale;
  const x=(l+r)/2,y=(t+b)/2,short=Math.min(r-l,b-t)/2;
  const strokes=[box(l,t,r,b)];
  if(shape==='EW'||shape==='cross')strokes.push([pt(r,y),pt(l,y)]);
  if(shape==='NS'||shape==='cross')strokes.push([pt(x,t),pt(x,b)]);
  if(shape==='hip'){
    const a=pt(l+short,t+short),z=pt(r-short,b-short);
    if(w!==d)strokes.push([a,z]);
    strokes.push([pt(l,t),a],[z,pt(r,b)],[pt(r,t),w<=d?a:z],[w<=d?z:a,pt(l,b)]);
  }
  return page(2,[label('ROOF PLAN',550,1060),label('Scale: 3/16″ = 1′',550,1080)],strokes);
}
const specs=(pitch=5.5,wall=12.5,...extra)=>page(3,[
  label('Eave height: '+feet(wall)),label('Roof pitch: '+pitch+'/12',900,131),
  ...extra.map((text,i)=>label(text,905,170+i*20))
]);
function southElevation(kind){
  const x=125,y=450,r=x+width*9,top=y-99,mid=(x+r)/2;
  const edge=kind==='shed'?[pt(x,top),pt(r,top-width*9/4)]:
    [pt(x,top),pt(mid,top-width*9/4),pt(r,top)];
  return page(4,[label('South elevation',mid,y+27),label('1/8" = 1\'',mid,y+43)],[
    [pt(x,y),...edge,pt(r,y),pt(x,y)],
    // Separate frame and glazing paths for each assembly.
    ...[8,20].flatMap(offset=>{
      const l=x+offset*9;
      return [box(l,y-63,l+27,y-27),box(l+2,y-61,l+25,y-29)];
    })
  ]);
}
async function generate(sheets){
  const progress=[];
  const result=await analyze(sheets,{onProgress:note=>progress.push(note)});
  assert.ok(result.ready,result.reason);
  assert.equal(result.ready.automatic,true);
  assert.equal(result.ready.newProject,true);
  assert.ok(progress.length>=2);
  const model=buildPlanProject(createProjectState(),result.ready,{lat:36.5,lng:-89.4});
  const saved=parseProject(JSON.parse(JSON.stringify(snapshotProject(model))));
  assert.deepEqual(saved.wallOpenings,model.wallOpenings);
  assert.deepEqual(saved.faces,model.faces);
  return {result,review:result.ready,model:saved};
}
function verifyRoof(model,w,d,ext,pitch,height,shape){
  const W=w+2*ext,D=d+2*ext,hip=shape==='hip',run=(hip?Math.min(w,d):shape==='EW'?d:w)/2;
  const totals=summarize(model.faces,model.origin,model.settings);
  near(totals.flat,W*D);
  near(totals.surface,W*D*Math.hypot(1,pitch/12));
  assert.ok(totals.count>0);
  assert.equal(model.faces.length,hip?4:2);
  const walls=getWalls(model);
  assert.equal(walls.length,4);
  for(let i=0;i<4;i++)near(walls[i].widthFeet,i%2?d:w);
  const ridge=hip?Math.abs(W-D):shape==='EW'?W:D;
  let ridges=0;
  for(const {face,flat,points,height:at} of totals.rows){
    near(face.eave,height-ext*pitch/12);
    const eave=face.bearing%180?D:W;
    const projected=hip?(eave+Math.max(0,eave-Math.min(W,D)))*Math.min(W,D)/4:W*D/2;
    near(flat/FT**2,projected);
    near(Math.max(...points.map(p=>at(p)/FT)),height+run*pitch/12);
    face.edges.forEach((edge,i)=>{
      if(edge==='Ridge'){ridges++;near(edgeSurfaceLength(face,i,model.origin),ridge);}
      if(edge==='Eave')near(edgeSurfaceLength(face,i,model.origin),eave);
    });
  }
  assert.equal(ridges,ridge===0?0:2);
}

const original=await generate([floor(),roof(),specs()]);
assert.deepEqual([original.review.width,original.review.depth,original.review.ridge],[width,depth,'EW']);
assert.match(original.result.sources.width,/outline/i);
assert.match(original.result.sources.ridge,/ridge/i);
assert.equal(original.review.roofLayout.overhang,1.5);
verifyRoof(original.model,width,depth,1.5,5.5,12.5,'EW');
// An explicit value on just one axis must still allow the other axis to
// come from an independently dimensioned outline. Repeated identical
// outlines on separate sheets corroborate the same size.
for(const sheets of [
  [floor(),roof(),specs(5.5,12.5,'Building width: 53.5 ft')],
  [floor(),roof(),specs(5.5,12.5,'Building depth: 31.25 ft')],
  [floor(),{...floor(),number:7},roof(),specs()]
]){
  const matching=await generate(sheets);
  verifyRoof(matching.model,width,depth,1.5,5.5,12.5,'EW');
}
// Same geometry, different labels, then move only the ridge strokes.
const relabeled=await generate([floor(),roof(),specs(8,15)]);
verifyRoof(relabeled.model,width,depth,1.5,8,15,'EW');
const rotated=await generate([floor(),roof('NS'),specs()]);
assert.equal(rotated.review.ridge,'NS');
verifyRoof(rotated.model,width,depth,1.5,5.5,12.5,'NS');
for(const [w,d,ext] of [[width,depth,1.5],[25,49,2],[30,30,.75]]){
  const hip=await generate([specs(),floor(w,d),roof('hip',w,d,ext)]);
  assert.equal(hip.review.roof,'hip');
  verifyRoof(hip.model,w,d,ext,5.5,12.5,'hip');
}

// Here the roof geometry, low wall and pitch come only from elevation paths.
const gable=await generate([floor(),southElevation('gable')]);
verifyRoof(gable.model,width,depth,0,6,11,'NS');
const shed=await generate([floor(),southElevation('shed')]);
assert.equal(shed.review.roof,'shed');
assert.equal(shed.review.downslope,'West');
assert.equal(shed.review.pitch,3);
assert.equal(shed.model.faces.length,1);
near(summarize(shed.model.faces,shed.model.origin,shed.model.settings).surface,width*depth*Math.hypot(1,.25));

const openings=page(5,[
  'W-2 3′ x 4′','South wall W-2 offset 8′ sill 3′', // also in elevation geometry
  'North wall door 3′ x 7′ offset 4′','North wall door 3′ x 7′ offset 4′',
  'North wall window 4′ x 3′ offset 5′ sill 2′', // overlaps the door
  'East wall door 3′ x 8′ offset 30′',           // beyond end of wall
  'West wall window 2′ x 3′ offset 2′ sill 10′', // above eave
  'West wall window 2′ x 3′ offset 8′',          // no sill
  'W-7 4′ x 8′'                                  // schedule only
].map((s,i)=>label(s,100,60+i*22)));
const placed=await generate([floor(),southElevation('gable'),openings]);
const locations=placed.review.openings.map(o=>[o.side,o.kind,o.offset,o.width,o.height,o.sill]);
assert.deepEqual(locations.sort(),[
  ['North','Door',4,3,7,0],['South','Window',8,3,4,3],['South','Window',20,3,4,3]
].sort());
assert.match(placed.review.notes.join(' '),/overlap/i);
assert.match(placed.review.notes.join(' '),/incomplete/i);
near(wallPanelLayout(placed.model).area,2*(width+depth)*11+width*width/4-2*3*4-3*7);

async function manual(sheets){
  const out=await analyze(sheets);
  assert.equal(out.ready,null,'Inconsistent or insufficient evidence must lead to review.');
  assert.ok(out.reason);
  assert.equal(out.newProject,true);
}
const unclosed=floor();unclosed.strokes[1].pop();
const wrongWidth=floor();wrongWidth.lines[2].text=feet(width+2);
const missingDepth=floor();missingDepth.lines.splice(3,1);
const noScale=floor();noScale.lines.splice(1,1);
for(const bad of [unclosed,wrongWidth,missingDepth,noScale])await manual([bad,roof(),specs()]);
// Both outer walls and an enclosed room have their own complete outlines
// and dimension strings. The room cannot replace the full enclosure, even
// if its labels are the only dimensions that survived PDF text extraction.
const nested=floor();
nested.lines.push(label('9′-8″',233.5,150),label('13′-4″',175,222,'y'));
const withRoom=await generate([nested,roof(),specs()]);
verifyRoof(withRoom.model,width,depth,1.5,5.5,12.5,'EW');
const roomOnly=structuredClone(nested);
roomOnly.lines.splice(2,2);
await manual([roomOnly,specs(5,11,'Gable roof','Ridge: east-west')]);
const roomAndSize=await generate([roomOnly,roof(),specs(5,11,'Building size: 53.5 ft x 31.25 ft')]);
verifyRoof(roomAndSize.model,width,depth,1.5,5,11,'EW');
// Two separately dimensioned buildings have no unique enclosing rectangle.
const detached=floor();
detached.strokes.push(box(880,135,1060,297));
detached.lines.push(label('20′',970,113),label('18′',852,216,'y'));
await manual([detached,specs(5,11,'Gable roof','Ridge: east-west')]);
await manual([floor(),roof('cross'),specs()]);
await manual([floor(),roof('unknown'),specs()]);
await manual([floor(),roof()]);
await manual([floor(),roof(),specs(4,11,'Pitch: 7/12')]);
await manual([floor(),roof(),specs(4,11,'Ridge direction: north-south')]);
await manual([floor(),roof('hip'),specs(4,11,'Gable roof')]);
await manual([floor(),roof(),specs(4,11,'Overhang: 3′')]);
await manual([floor(),roof(),southElevation('gable')]); // EW plan vs NS elevation
await manual([floor(),roof(),{...roof('NS'),number:7},specs()]);
await manual([floor(),{...floor(46,34),number:7},roof(),specs()]);
await manual([floor(),roof(),specs(5,211)]); // wall height beyond planner limits
// A contradictory smaller footprint would fit the same roof if the
// importer silently increased the overhang. Neither source may be ignored.
await manual([floor(),roof(),specs(5,12,'Building size: 51.5 ft x 29.25 ft')]);
await manual([floor(),roof(),specs(5,12,'Overall width: 51.5 ft')]);
await manual([floor(),specs(5,12,'Building size: 51 ft x 31.25 ft','Gable roof','Ridge: north-south')]);
for(const [pitch,height] of [[5,11],[6,12]]){
  await manual([floor(),southElevation('gable'),specs(pitch,height,'Gable roof','Ridge: north-south')]);
}
await manual([floor(),roof('hip'),specs(5,12,'Ridge direction: north-south')]);
await manual([floor(),roof('hip'),specs(5,12,'Downslope: north')]);
const controller=new AbortController();
controller.abort();
await assert.rejects(analyze([floor(),roof(),specs()],{signal:controller.signal}),{name:'AbortError'});
console.log('Automatic building tests passed for new floor, roof, elevation and opening geometry, save/open, conflicts and review.');
