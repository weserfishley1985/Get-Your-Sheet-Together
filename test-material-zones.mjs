import assert from 'node:assert/strict';
import {FT,unproject,summarize} from './dist/geometry.mjs';
import {createProjectState,snapshotProject,parseProject} from './dist/project.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {quoteTotals,buildReportHtml} from './dist/report.mjs';
import {roofTrimLayout} from './dist/roof-trim.mjs';

const s=createProjectState();
const point=(x,y)=>unproject({x:x*FT,y:y*FT},s.origin);
s.settings.width=18;
s.settings.profileId='ms-200';
s.wallPanels={width:16,maxLength:35,profileId:'board-batten',show:true,overrides:[
 {wallId:'office',profileId:'smoothwall-1-5',width:12,panStyle:'flat',color:'#99aabb'},
 {wallId:'return',reference:true}
]};
s.walls=['shop','office','return'].map((id,i)=>({id,name:id,a:point(12*i,0),b:point(12*i+12,0),height:10}));
s.wallOpenings=[{wallId:'office',kind:'Infill',id:'spandrel',width:4,height:3,sill:4,offset:3}];
s.faces=['metal','membrane','deck'].map((id,i)=>({id,name:id,
 points:[[0,0],[12,0],[12,10],[0,10]].map(([x,y])=>point(x+15*i,y)),
 pitch:0,bearing:0,eave:10,edges:['Eave','Rake','Eave','Rake'],...(i?{covering:id}:{})}));
s.trim.eave=true;
s.quote.pricing={Wall:{unit:'lf',rate:1}};
const snap=snapshotProject(s);
const check=p=>{
 const summary=summarize(p.faces,p.origin,p.settings);
 const table=panelSchedule(p,summary),{layout}=table;
 assert.deepEqual(summary.rows.map(r=>r.panels.length),[8,0,0]);
 assert.ok(Math.abs(summary.metalSurface-120)<1e-6);
 assert.ok(Math.abs(summary.surface-360)<1e-6);
 assert.deepEqual(layout.rows.map(r=>r.count),[9,12,0]);
 assert.equal(layout.rows[1].settings.profileId,'smoothwall-1-5');
 assert.equal(layout.rows[1].settings.panStyle,'flat');
 assert.ok(Math.abs(layout.area-228)<1e-6);
 assert.ok(Math.abs(layout.orderArea-240)<1e-6);
 assert.equal(roofTrimLayout(p).segments.length,2);
 const csv=cutListCsv(table);
 assert.match(csv,/"office",12,.*SmoothWall/);
 assert.match(csv,/"shop",16,.*Board and Batten/);
 assert.doesNotMatch(csv,/"membrane"|"deck"|"return"/);
 const html=buildReportHtml({state:p,summary,edgeTotals:{},cutGroups:[],reportType:'material'});
 assert.ok(html.includes('SmoothWall')&&html.includes('Board and Batten'));
 return quoteTotals(p,summary).total;
};
assert.equal(check(parseProject(snap)),210);
check(readPortableModel(portableModel(s)));
assert.equal(parseProject({...createProjectState(),version:15}).faces.length,0);
for(const mutate of [x=>x.faces[1].covering='bad',x=>x.wallPanels.overrides[0].width=16,
 x=>x.wallPanels.overrides[0].wallId='missing',x=>x.wallPanels.overrides[1].wallId='office']){
 const bad=structuredClone(snap);mutate(bad);assert.throws(()=>parseProject(bad));
}
console.log('PASS mixed roof references, two wall products, wood infill, panel exports and restored profile assignments');
