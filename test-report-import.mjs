import assert from 'node:assert/strict';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {buildReportHtml} from './dist/report.mjs';
import {readReportModel,verifyReportModel} from './dist/report-import.mjs';
import {reportEvidence,lookupPrintedReport,lookupDrawingCopy} from './dist/reviewed-plans.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState} from './dist/project.mjs';
import {summarize} from './dist/geometry.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

const base=createProjectState();
const state=buildPlanProject(base,{width:30,depth:18,wallHeight:10,pitch:2,roof:'shed',downslope:'North',name:'Sample',openings:[]},base.origin);
const summary=summarize(state.faces,state.origin,state.settings);
const r=summary.count,w=wallPanelLayout(state).count;
const quote=buildReportHtml({state,summary,edgeTotals:{},cutGroups:[],reportType:'quote'});
assert.ok(quote.includes('Taylor Panel Lab<small>Plan your entire metal exterior in one place</small>'));
const stamp='data:image/png;base64,iVBORw0KGgo=';
for(const reportType of ['quote','material','views','panels','full']){
 const html=buildReportHtml({state,summary,edgeTotals:{},cutGroups:[],reportType,logo:stamp});
 assert.equal(html.split(stamp).length,2);
 assert.match(html,/<thead><tr><td><div class="report-head"><img class="report-logo"/);
 assert.match(html,/display:table-header-group/);
}
const line=(text,x=40,y=33)=>({text,x,y});
const cover={width:612,height:792,annotations:[],lines:[
  line('Taylor Panel Lab',40,23),line('PROJECT REPORT',490,23),line('Plan your entire metal exterior in one place',40,36),
  line('Sample',40,76),line('January 1, 2026',495,103),
  line('TOTAL PANELS',56,422),line('ROOF & CANOPIES',233,422),line('WALL SIDING',410,422),
  line(String(r+w),56,451),line(String(r),233,451),line(String(w),410,451)
]};
const pages=[cover];
const doc={pages,modelAttachment:async()=>new TextEncoder().encode(JSON.stringify(state))};
assert.equal((await readReportModel(doc)).project.faces.length,1);
const legacy={...cover,lines:[line('Older masthead'),line('PROJECT REPORT',490),...cover.lines.slice(3)]};
const previous={...cover,lines:[line('Get Your Sheet Together',40,23),...cover.lines.slice(1)]};
assert.equal((await readReportModel({...doc,pages:[previous]})).project.faces.length,1);
for(const page of [cover,previous,legacy]){
  await assert.rejects(analyzeBlueprint({pages:[page]},'report.pdf'),/Select the original blueprint/);
}
const alternateHeader={...cover,lines:[cover.lines[0],cover.lines[2],cover.lines[1]]};
assert.match((await readReportModel({pages:[alternateHeader],modelAttachment:async()=>null})).notice,/no matching editable model/);
assert.equal((await readReportModel({...doc,pages:[legacy]})).project.faces.length,1);
assert.equal(await readReportModel({pages:[{lines:legacy.lines.slice(0,4)}]}),null);
assert.equal((await readReportModel({...doc,modelAttachment:async()=>null})).project,undefined);
assert.equal((await readReportModel({...doc,modelAttachment:async()=>'{}'})).project,undefined);
assert.equal(await readReportModel({pages:[{lines:[line('Floor plan')]}]}),null);
const evidence=reportEvidence(pages);
cover.lines[4].text='January 2, 2026';
assert.deepEqual(reportEvidence(pages),evidence);
cover.lines[9].text='900';
assert.notDeepEqual(reportEvidence(pages),evidence);
assert.throws(()=>verifyReportModel(state,pages),/counts/);
assert.equal((await readReportModel(doc)).project,undefined);
assert.equal(await lookupPrintedReport(pages),null);
assert.equal(await lookupDrawingCopy({size:1024},pages,()=>{throw Error('Should not run')}),null);
console.log('Report detection, date handling, invalid attachment and count mismatch passed.');

