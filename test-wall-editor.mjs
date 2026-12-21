import assert from 'node:assert/strict';
import {FT,unproject,summarize} from './dist/geometry.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';
import {wallCutsCsv,printCutSheets} from './dist/wall-cut-sheet.mjs';

const state=createProjectState();
state.walls=[{id:'side',name:'Side',a:{...state.origin},
 b:unproject({x:24*FT,y:0},state.origin),height:10}];
const schedule=p=>panelSchedule(p,summarize(p.faces,p.origin,p.settings));
const roof=schedule(state).roof;
const save=p=>parseProject(JSON.stringify(snapshotProject(p)));
const embed=p=>readPortableModel(portableModel(p));
const legacy=save(state);
assert.equal(schedule(legacy).wall.gauge,'');
assert.equal(schedule(legacy).wall.qty,8);
state.wallPanels={...legacy.wallPanels,profileId:'board-batten',panStyle:'light-striated',
 width:16,gauge:'24 ga',show:true,maxLength:9,allowance:1,color:'#e8eade',colorName:'ArmorTech / Polar White'};
for(const copy of [save(state),embed(state)]){
 const {wall,layout}=schedule(copy);
 assert.equal(wall.gauge,'24 ga');
 assert.equal(wall.finish,'ArmorTech / Polar White');
 assert.equal(wall.qty,18);
 assert.equal(layout.oversize,18);
 assert.equal(layout.rows[0].panels[0].length,121/12);
 assert.equal(copy.wallPanels.panStyle,'light-striated');
 assert.match(cutListCsv(schedule(copy)),/Board and Batten Siding Panel.*24 ga/);
 const row=layout.rows[0];
 assert.match(wallCutsCsv(copy,layout,row),/Board and Batten Siding Panel.*24 ga/);
 assert.match(printCutSheets(copy,layout,row,row.panels),/Board and Batten Siding Panel.*24 ga/);
 copy.wallPanels.width=12;
 assert.equal(schedule(copy).wall.qty,24);
}
assert.deepEqual(schedule(state).roof,roof);
delete state.wallPanels.profileId;
delete state.wallPanels.panStyle;
Object.assign(state.wallPanels,{panelType:'Custom rib',width:15.25,maxLength:12});
for(const copy of [save(state),embed(state)]){
 const {wall,layout}=schedule(copy);
 assert.equal(wall.name,'Custom rib');
 assert.equal(wall.settings.width,15.25);
 assert.equal(layout.oversize,0);
 assert.equal(wall.gauge,'24 ga');
}
console.log('PASS wall profile, gauge, cut lengths, saved and portable settings');
