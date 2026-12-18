import assert from 'node:assert/strict';
import {FT, area, unproject} from './dist/geometry.mjs';
import {openingCorners, validateOpening, wallCellCorners, wallPanelSeams} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {wallPanelSurface} from './dist/panel-surfaces.mjs';
import {printCutSheets, wallCutsCsv} from './dist/wall-cut-sheet.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-5, actual+' vs '+expected);
const origin = {lat:38, lng:-121};
const wall = {id:'end', name:'End', a:origin, b:unproject({x:9*FT,y:0},origin), height:12};
const window = {id:'upper', wallId:wall.id, kind:'Window', offset:1, width:6, sill:3, height:2, endHeight:5};
const state = {origin, walls:[wall], wallPanels:{width:36}, wallOpenings:[window]};
const layout = wallPanelLayout(state);
const row = layout.rows[0];
close(row.area, 9*12-6*3.5);
assert.deepEqual(openingCorners(window), [[1,3],[7,3],[7,8],[1,5]]);
const topCell = row.panels[1].cells.find(c=>c.bottom>0);
assert.deepEqual(wallCellCorners(topCell), [[3,6],[6,7.5],[6,12],[3,12]]);
close(topCell.bottom, 6.75);
const seams = wallPanelSeams(row);
assert.ok(seams.some(s=>s.station===3 && s.bottom===6 && s.top===12));
assert.ok(seams.some(s=>s.station===6 && s.bottom===7.5 && s.top===12));
const cuts = row.panels.flatMap(panel=>panel.cutouts);
close(cuts.reduce((sum,cut)=>sum+area(cut.points)/144,0), 21);
assert.deepEqual(cuts[1].points, [{x:0,y:36},{x:36,y:36},{x:36,y:90},{x:0,y:72}]);
for(const output of [printCutSheets(state,layout,row,row.panels),wallCutsCsv(state,layout,row)]){
  assert.match(output,/Head at left 72″ · at right 90″/);
}

// Sum the projected triangles of the installed face, including strip seams.
const positions = wallPanelSurface(row, [[0,0],[36,0]]);
let material = 0;
for(let i=0;i<positions.length;i+=9){
  material += area([i,i+3,i+6].map(j=>({x:positions[j]/FT,y:positions[j+1]/FT})));
}
close(material, row.area);

// Only the common horizontal span matters when an upper opening is stacked.
const above = {...window, id:'higher', offset:1, width:2, sill:6, height:1, endHeight:1};
validateOpening(row, above, [window]);
assert.throws(()=>validateOpening(row,{...above,width:2.1},[window]),/overlaps/);
assert.throws(()=>validateOpening(row,window,[{...above,width:2.1}]),/overlaps/);
for(const endHeight of [NaN,0,-1,10])assert.throws(()=>validateOpening(row,{...window,endHeight}),/fit/);
const slope = {...row,profile:{segments:[{left:0,right:9,topLeft:4.5,topRight:9}]}};
validateOpening(slope,window);
assert.throws(()=>validateOpening(slope,{...window,height:2.1}),/fit/);

// With a lowered roof the last two feet lose one triangular square foot.
wall.height = 7;
for(const [height,endHeight] of [[2,5],[5,2]]){
  state.wallOpenings = [{...window,height,endHeight}];
  const clipped = wallPanelLayout(state).rows[0];
  assert.equal(clipped.cutReview,true);
  close(clipped.area, 9*7-20);
  const pieces = clipped.panels.flatMap(p=>p.cutouts);
  close(pieces.reduce((sum,cut)=>sum+area(cut.points)/144,0), 20);
  assert.ok(pieces.some(cut=>cut.edges.includes('top')));
}
console.log('PASS: sloped openings, stacked clearance, wall material, seams, cut coordinates and roof clipping');
