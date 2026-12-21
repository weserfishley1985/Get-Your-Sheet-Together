import assert from 'node:assert/strict';
import {resolveHeights} from './dist/scan-schedule.mjs';

const floor=[{x:0,y:0},{x:80,y:0},{x:80,y:25}];
const example=(kind,mark,width,height,source)=>({
 kind,mark,width:width/12,height:height/12,sill:0,wallIndex:0,offset:1,confidence:'low',source
});
const peers=(o,height)=>[10,20].map(offset=>({...o,offset,confidence:'high',height:height/12,sill:1.5,source:'Elevation'}));
const read=(rows,entries,lead=.15)=>resolveHeights(rows,floor,1,entries,
 new Map(rows.map(o=>[o,{c:o.mark,score:.72,lead}])));
const win=example('Window','K',42,87,'Matching windows');
const schedule={kind:'Window',mark:'K',sheet:8,widths:[42],heights:[72,84],extras:[12,18]};
assert.equal(read([win,...peers(win,90)],[schedule]),1);
assert.equal(win.height,7.5);
assert.match(win.source,/sheet 8 .*mark K .*72″ \+ 18″ transom/);
for(const change of ['no peer','conflict','duplicate','weak','ambiguous']){
 const uncertain={...win,confidence:'low',source:'Matching windows'};
 const group=[uncertain,...peers(uncertain,90)],entries=[{...schedule}];
 if(change==='no peer')group.pop();
 if(change==='conflict')group[1].height=8;
 if(change==='duplicate')entries.push(schedule);
 if(change==='ambiguous')entries[0].extras=[18,6];
 assert.equal(read(group,entries,change==='weak'?.01:.16),0);
 assert.equal(uncertain.confidence,'low');
}
const leaf=example('Door','6',72,96,'Repeated door rails');
const pair={kind:'Door',mark:'6',double:true,sheet:4,widths:[60,72],heights:[72,96],extras:[0]};
assert.equal(read([{...leaf,source:'Default'}],[pair]),0);
assert.equal(read([leaf],[{...pair,extras:[20]}]),0);
assert.equal(read([leaf],[pair]),1);
assert.match(leaf.source,/double · 72″ × 96″/);
assert.equal(leaf.confidence,'high');
