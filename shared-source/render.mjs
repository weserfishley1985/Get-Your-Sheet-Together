import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');

// Reuse the main application's complete module registry. Only the initial
// state, encrypted content loader and controls differ on the share page.
export function sharedPage(src,poster){
function sub(a,b){ const next=src.replace(a,()=>b); assert.notEqual(next===src,true,String(a).slice(0,100));src=next; }
sub(poster,'');
sub('<title>Get Your Sheet Together</title>','<title>Shared project | Get Your Sheet Together</title><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow,noarchive,nosnippet">');
const brand=src.match(/<div class="brand">.*?<\/div><\/div>/)?.[0];
assert.ok(brand);
sub(/<div class="preview-files">[\s\S]*?<\/div><\/header>/,'</header>');

sub('</style>',read('share.css')+'\n'+read('sheets.css')+'\n'+'\n</style>');
sub(/<body data-start-scene="workshop">[\s\S]*?<header>/, '<body data-start-scene="workshop" class="overview shareLocked">'+read('share.html').replaceAll('<!--brand-->',brand)+'<header>');
sub('state=previewWorkshop();','state=parseProject(sharedProject);');
sub('function updateMetrics(){',`function updateMetrics(){
 refreshShareContext(state);
 try{
  const walls=use('wall-panels').wallPanelLayout(state);
  $('#shareWallQty').textContent=walls.count;
  $('#shareAllQty').textContent='· '+(summary.count+walls.count);
  $('#shareWallQty').dataset.warning=walls.oversize?walls.oversize+' wall panels exceed '+walls.settings.maxLength+' ft limit':walls.rows.some(r=>r.cutReview)?'Review wall cuts':'';
 }catch{
  $('#shareWallQty').textContent='Check walls';
  $('#shareAllQty').textContent='';
  $('#shareWallQty').dataset.warning='Review wall settings';
 }
`);
sub('goStep(5);fit();updateEditor();',`goStep(5);
 if(state.ui.map)map.setView([state.ui.map.center.lat,state.ui.map.center.lng],state.ui.map.zoom);
 else fit();
 updateEditor();
 pendingCamera=state.ui.camera;`);
// At first load, frame the saved view for the recipient's display. The regular
// Open command still uses the exact stored radius for the user's own projects.
sub('if(pendingCamera){viewer.setViewState(pendingCamera);pendingCamera=null;}',`if(pendingCamera){
   if(document.body.classList.contains('overview')&&!pendingCamera.zoom){
    if(!usingCompatibility){
     const minRadius=viewer.getViewState().radius;
     viewer.setViewState({...pendingCamera,radius:Math.max(minRadius,pendingCamera.radius)});
    }
   }else viewer.setViewState(pendingCamera);
   pendingCamera=null;
  }`);
sub("$('#saveStatus').textContent='Sample workshop';","$('#saveStatus').textContent='Local copy';");
sub('GIS User Community\'}).addTo(map);','GIS User Community\'});');
sub("if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;","if(e.target.closest('dialog') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;");
sub("The interactive 3D view could not start. Download the planner and open it in Chrome.","3D could not start. Open the full planner and select Plan, or try a current browser.");
sub(/async function pdfLibrary\(\) \{[\s\S]*?\n\}/,'async function pdfLibrary(){return sharedReader()}');
sub('const readerBase = \'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/5.4.624/\';','// Local PDF.js files. See PDFJS-LICENSE.txt.');

const first=src.indexOf("const originalPreview='<!doctype html>");
const begin=src.indexOf("'use strict';\nconst factories",first);
const end=src.lastIndexOf("\nuse('app');");
assert.ok(first>=0&&begin>first&&end>begin);

const program="(async function(){\n"+src.slice(begin,end)+'\n'+read('sheets.mjs').replace('export function setupSheets','function setupSheets')+'\n'+read('share-ui.js')+String.raw` 
})().catch(function(error){
  document.body.classList.add('shareLocked');
  document.getElementById('shareGate').hidden=false;
  const missing=error.message==='incomplete';
  document.getElementById('gateStatus').textContent=missing?'The link is incomplete. Ask the sender to copy the entire project link, including everything after the #.':'This project could not open. Check your connection and use the complete original link in a current browser.';
  const retry=document.getElementById('shareRetry');
  retry.hidden=missing;
  retry.onclick=()=>location.reload();
});
window.addEventListener('hashchange',()=>location.reload());
`;
new Function(program);
const output=src.slice(0,first)+program+'\n</script></body></html>';
assert.ok(!/id="threeFirstFrame"|originalPreview|id="savePreview"|state=previewWorkshop\(\)|cdnjs.cloudflare.com\/ajax\/libs\/pdf/.test(output));

return output;
}
