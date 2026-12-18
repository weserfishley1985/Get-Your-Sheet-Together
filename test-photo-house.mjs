import assert from 'node:assert/strict';
import {buildPhotoHouse} from './dist/photo-house.mjs';
import {parseProject,snapshotProject} from './dist/project.mjs';
import {FT,junctionReport,project,summarize,vertexJunctionReport} from './dist/geometry.mjs';
import {getWalls,wallBlankHeight} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';

const input={width:40,depth:24,wallHeight:12,pitch:6,roof:'hip',center:{lat:45,lng:0}};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' differs from '+b);
let serial=0;
const next=()=>'part-'+(++serial);
for(const variation of [{},{roof:'gable'},{roof:'front-gable'},{roof:'flat',pitch:0},
 {width:24,depth:24},{width:19.5,depth:32.75,pitch:4.5,wallHeight:9.75}]){
 const request={...input,...variation},original=structuredClone(request);
 const {roof,width,depth,wallHeight,pitch}=request;
 const model=buildPhotoHouse(request,next),{faces,settings,wallPanels,ui,origin}=model;
 assert.deepEqual(request,original);
 assert.deepEqual(origin,input.center);
 assert.equal(model.address,'');
 assert.equal(model.quote.projectName,'Photo house estimate');
 assert.match(model.quote.notes,/unverified.*right angles.*south.*before ordering/i);
 assert.equal(model.wallOpenings.length,0);
 assert.equal(model.building.parts.length,1);
 const part=model.building.parts[0];
 assert.deepEqual(part.footprint,model.outlines[0].points);
 assert.notEqual(part.footprint,model.outlines[0].points);
 assert.deepEqual(part.roofFaceIds,faces.map(f=>f.id));
 assert.equal(new Set([...part.roofFaceIds,part.id,model.outlines[0].id]).size,faces.length+2);
 assert.deepEqual([ui.step,ui.view,ui.showPanels,ui.selectedFaceId],[5,'three',true,faces[0].id]);
 assert.deepEqual([settings.profileId,settings.width,settings.panStyle,settings.maxLength],
  ['versa-span-produced-in-salem',16,'striated',60]);
 assert.deepEqual([wallPanels.profileId,wallPanels.width,wallPanels.panStyle,wallPanels.maxLength,
  wallPanels.color,wallPanels.colorName,wallPanels.show],['board-batten',16,'light-striated',35,'#e8eade','Polar White',true]);
 assert.equal(model.materials.gauge,'24 ga');

 // Every orientation retains identical wall indices for photo placement.
 const walls=getWalls(model),sides=['South','East','North','West'];
 assert.equal(walls.length,4);
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
 for(const [i,wall] of walls.entries()){
  const p=project(part.footprint[i],origin);
  close(p.x/FT,corners[i][0]*width/2);
  close(p.y/FT,corners[i][1]*depth/2);
  assert.equal(wall.id,part.id+':'+i);
  assert.ok(wall.name.endsWith(sides[i]+' wall'));
  assert.equal(wall.profile.needsReview,false);
  close(wall.widthFeet,i%2?depth:width);
  const rises=roof===(i%2?'gable':'front-gable');
  close(wallBlankHeight(wall,0,wall.widthFeet),wallHeight+(rises?wall.widthFeet*pitch/24:0));
 }
 const span=roof==='gable'?depth:roof==='front-gable'?width:Math.min(width,depth);
 const gable=roof.endsWith('gable');
 close(wallPanelLayout(model).area,2*(width+depth)*wallHeight+(gable?span*span*pitch/24:0));
 const summary=summarize(faces,origin,settings);
 close(summary.flat,width*depth);
 close(summary.surface,width*depth*Math.hypot(1,pitch/12));
 const peak=Math.max(...summary.rows.flatMap(row=>row.points.map(p=>row.height(p)/FT)));
 close(peak,wallHeight+span*pitch/24);
 assert.ok(summary.rows.every(r=>r.panels.length>0));
 assert.equal(faces.length,roof==='hip'?4:gable?2:1);
 assert.ok(faces.every(f=>f.pitch===pitch&&f.eave===wallHeight));
 const edges=faces.flatMap(f=>f.edges);
 assert.equal(edges.filter(e=>e==='Hip').length,roof==='hip'?8:0);
 assert.equal(edges.filter(e=>e==='Ridge').length,gable||roof==='hip'&&width!==depth?2:0);
 assert.equal(edges.filter(e=>e==='Rake').length,gable?4:0);
 assert.equal(edges.filter(e=>e==='Eave').length,gable?2:4);
 assert.ok([...junctionReport(faces,origin,.001),...vertexJunctionReport(faces,origin,.001)]
  .every(j=>j.status==='aligned'));
 assert.deepEqual(parseProject(JSON.stringify(snapshotProject(model))),model);
 const reopened=readPortableModel(JSON.stringify(portableModel(model)));
 close(summarize(reopened.faces,reopened.origin,reopened.settings).flat,width*depth);
 assert.deepEqual(reopened.settings,settings);
 assert.deepEqual(reopened.wallPanels,wallPanels);
}

// A newly placed opening stays on the same physical wall after a JSON save.
const edited=buildPhotoHouse(input,next),front=getWalls(edited)[0];
edited.wallOpenings.push({id:next(),wallId:front.id,kind:'Window',width:4,height:3,sill:3,offset:5});
const restored=parseProject(JSON.stringify(snapshotProject(edited)));
assert.equal(getWalls(restored)[0].openings[0].width,4);
close(wallPanelLayout(restored).area,2*(input.width+input.depth)*input.wallHeight-12);
assert.throws(()=>buildPhotoHouse({...input,width:24.05},next),/hip ridge/);
for(const invalid of [{width:NaN},{depth:0},{width:501},{depth:'24'},{pitch:25},{pitch:0},
 {wallHeight:-1},{wallHeight:201},{roof:'flat'},{roof:'shed'},{center:null},
 {center:{lat:86,lng:0}},{center:{lat:0,lng:181}}]){
 assert.throws(()=>buildPhotoHouse({...input,...invalid},next));
}
assert.throws(()=>buildPhotoHouse(input,()=>'duplicate'));
console.log('Photo house directions, roof styles, area, profiles, linked walls, openings and round trips passed.');
