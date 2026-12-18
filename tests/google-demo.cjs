// Start a local HTTP server at the project root. Then run with Playwright installed:
// node tests/google-demo.cjs http://127.0.0.1:41836/ [path-to-chrome]
// Every external request is intercepted. No Google credentials or network access required.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.argv[2];
assert.equal(new URL(base).hostname,'127.0.0.1');
const token='synthetic-test-credential-12345678';
// Synthetic orthophoto. The roof has a 2.5 m x 6 m projection centered
// on the west wall. It uses the same 0.25 m pixels as the image service.
function sampleRoof(width){
 const {deflateSync,crc32}=require('node:zlib');
 const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
 const chunk=(name,bytes)=>{
  const data=Buffer.concat([Buffer.from(name),bytes]);
  return Buffer.concat([uint(bytes.length),data,uint(crc32(data))]);
 };
 const row=1+width*3,rgb=Buffer.alloc(width*row);
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const dx=(x+.5-width/2)/4,dy=(y+.5-width/2)/4;
  const roof=Math.abs(dx)<8&&Math.abs(dy)<11.1||dx>=-10.5&&dx<0&&Math.abs(dy)<3;
  rgb.set(roof?[163,170,180]:[58,112,44],y*row+1+3*x);
 }
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  chunk('IHDR',Buffer.concat([uint(width),uint(width),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(rgb)),chunk('IEND',Buffer.alloc(0))]);
}
const loader=`
class TestMap{
 constructor(el,options){
  if(options.mapTypeId!=='satellite')throw Error();
  this.el=el;this.center=options.center;this.zoom=options.zoom;el.textContent='Click a test roof';
 }
 addListener(name,cb){if(name==='click')this.el.onclick=()=>cb({latLng:{toJSON:()=>this.center}})}
 setCenter(p){this.center=p}
 setZoom(z){this.zoom=z}
 getZoom(){return this.zoom}
 fitBounds(){}
}
class Polygon{
 constructor(o){
  if(o.editable||![4,8].includes(o.paths.length))throw Error();
  this.el=o.map.el;this.el.textContent='Test overlay';
 }
 setMap(){this.el.textContent='Click a test roof'}
}
class Polyline{
 constructor(o){if(o.editable||o.path?.length!==2)throw Error('Invalid roof line');}
 setMap(){}
}
window.google={maps:{Map:TestMap,Polygon,Polyline,LatLngBounds:class{extend(){}},event:{addListenerOnce(m,n,cb){cb()}}}};
window.startSatellite();
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.argv[3],headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
 try{
 for(const mobile of [false,true]){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1450,height:870},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
  page.setDefaultTimeout(5500);
  let loads=0,mode='denied',sawKeyElsewhere=false;
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.hostname==='maps.googleapis.com'&&url.pathname==='/maps/api/js'){
    assert.equal(url.searchParams.get('key'),token);
    ++loads;
    const body=mode==='denied'?'window.gm_authFailure()':loader;
    return r.fulfill({contentType:'text/javascript',body});
   }
   if(url.href.includes(token)||JSON.stringify(r.request().headers()).includes(token))sawKeyElsewhere=true;
   if(url.hostname==='127.0.0.1')return r.continue();
   const send=(json,status=200)=>r.fulfill({headers:{'access-control-allow-origin':'*'},json,status}).catch(()=>{});
   if(url.hostname==='geocode.arcgis.com')return send({candidates:[{address:'Test location',location:{x:-123.036,y:44.943}}]});
   if(mode==='extra'&&url.hostname==='imagery.oregonexplorer.info'){
    const width=Number(url.searchParams.get('size').split(',')[0]);
    assert.equal(width,172);
    return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/png',body:sampleRoof(width)});
   }
   if(url.hostname==='services2.arcgis.com'){
    const ring=[[-123.0361,44.9431],[-123.0359,44.9431],[-123.0359,44.9429],[-123.0361,44.9429],[-123.0361,44.9431]];
    return send({features:[{type:'Feature',geometry:{type:'Polygon',coordinates:[ring]}}]});
   }
   return send({},503);
  });
  await page.goto(base+'?google-test=1');
  const f=page.frameLocator('#googleMapTest iframe'),control=id=>f.locator('#'+id);
  const parent=id=>page.locator('#'+id);
  const assertBlank=async()=>{
   for(const id of ['count','outlineCount','panelCount'])assert.equal(await parent(id).textContent(),'0',id);
   assert.equal(await parent('address').inputValue(),'');
   assert.match(await parent('mapView').getAttribute('class'),/\bactive\b/);
   assert.equal(await parent('three').isVisible(),false);
  };
  const click=async el=>mobile?el.tap():el.click();
  const connect=async value=>{
   await control('key').fill(value);
   await click(control('go'));
  };
  await control('key').waitFor();
  await assertBlank();
  await connect('bad');
  await control('problem').filter({hasText:'Paste only'}).waitFor();
  assert.equal(loads,0);
  await connect(token);
  await control('problem').filter({hasText:'could not authorize'}).waitFor();
  assert.equal(await control('key').inputValue(),'');
  assert.equal(await parent('outlineCount').textContent(),'0');
  await click(control('again'));
  mode='connected';
  await control('connect').waitFor();
  await connect(token);
  await control('map').waitFor();
  assert.equal(await control('key').inputValue(),'');
  await control('address').fill('Test location');
  await click(control('locate').getByRole('button',{name:'Find'}));
  await control('hint').filter({hasText:'Click inside'}).waitFor();
  await click(control('map'));
  await control('match').waitFor();
  assert.equal(await control('map').innerText(),'Test overlay');
  assert.match(await control('area').textContent(),/Mapped footprint/);
  assert.equal(await parent('outlineCount').textContent(),'0');
  const original=await control('area').textContent();
  assert.equal(await control('variant').isVisible(),false);
  await click(control('retry'));
  await control('match').waitFor({state:'hidden'});
  mode='extra';
  await click(control('map'));
  await control('variant').filter({hasText:'Original'}).waitFor();
  const detailed=await control('area').textContent();
  assert.match(detailed,/1 added section/);
  assert.match(await control('source').textContent(),/OSIP/);
  assert.equal(await parent('outlineCount').textContent(),'0');
  await click(control('variant'));
  await control('variant').filter({hasText:'With sections'}).waitFor();
  assert.equal(await control('area').textContent(),original);
  assert.doesNotMatch(await control('source').textContent(),/OSIP/);
  await click(control('variant'));
  await control('variant').filter({hasText:'Original'}).waitFor();
  assert.equal(await control('area').textContent(),detailed);
  await click(control('accept'));
  await parent('googleMapTest').waitFor({state:'detached'});
  assert.equal(new URL(page.url()).search,'');
  assert.equal(await parent('outlineCount').textContent(),'1');
  assert.equal(await parent('count').textContent(),'0');
  assert.equal(await parent('address').inputValue(),'Test location');
  assert.match(await parent('map').getAttribute('class'),/plan-mode/);
  const done=page.waitForEvent('download');
  await click(parent('save'));
  const saved=fs.readFileSync(await (await done).path(),'utf8');
  assert.ok(!saved.includes(token)&&!saved.includes('google-test'));
  assert.equal(JSON.parse(saved).outlines[0].points.length,8);
  assert.match(JSON.parse(saved).outlines[0].name,/OSIP/);
  await click(parent('undo'));
  await assertBlank();
  await click(parent('tryGoogleMaps'));
  await control('key').waitFor();
  assert.equal(await control('key').inputValue(),'');
  await click(control('cancel'));
  await parent('googleMapTest').waitFor({state:'detached'});
  assert.equal(loads,2);
  assert.equal(sawKeyElsewhere,false);
  assert.deepEqual(errors,[]);

  // Build separately from the same mapped roof. The fixture supplies only
  // the photo and footprint. The lidar endpoint still returns HTTP 503.
  await click(parent('tryGoogleMaps'));
  await connect(token);
  await control('map').waitFor();
  assert.equal(await control('key').inputValue(),'');
  await control('address').fill('Test location');
  await click(control('locate').getByRole('button',{name:'Find'}));
  await control('hint').filter({hasText:'Click inside'}).waitFor();
  await click(control('map'));
  await control('variant').filter({hasText:'Original'}).waitFor();
  assert.equal(await control('area').textContent(),detailed);
  await control('estimate').waitFor({state:'visible'});
  // Only preview tokens cross from the Google test frame. Adjustments are
  // made on the independent imagery in the parent document.
  await click(control('fineTune'));
  await parent('otMap').waitFor();
  await click(parent('otNorth'));
  await click(parent('otCancel'));
  await parent('outlineTuner').waitFor({state:'detached'});
  assert.equal(await control('area').textContent(),detailed);
  await click(control('fineTune'));
  await click(parent('otRoof'));
  await parent('otShape').selectOption('hip');
  await parent('otPitch').fill('5.5');
  await parent('otPitch').blur();
  await parent('otEave').fill('11');
  await parent('otEave').blur();
  await click(parent('otApply'));
  await control('area').filter({hasText:'Adjusted'}).waitFor();
  await click(control('variant'));
  await control('variant').filter({hasText:'Adjusted'}).waitFor();
  await click(control('variant'));
  await control('estimate').filter({hasText:'5.5/12'}).waitFor();
  const estimate=await control('estimate').innerText();
  const planes=Number(estimate.match(/(\d+) (?:roof )?planes?\b/i)?.[1]);
  assert.ok(planes>1,estimate);
  assert.match(estimate,/selected settings/i);
  assert.doesNotMatch(estimate,/estimated from lidar/i);
  const build=control('build3D').filter({hasText:'Build 3D'});
  await build.waitFor({state:'visible'});
  assert.equal(await build.isEnabled(),true);
  assert.equal(await parent('outlineCount').textContent(),'0');
  await click(build);
  await parent('googleMapTest').waitFor({state:'detached'});
  await parent('three').waitFor({state:'visible'});
  assert.equal(await parent('map').isVisible(),false);
  assert.equal(await parent('outlineCount').textContent(),'1');
  assert.equal(Number(await parent('count').textContent()),planes);
  assert.equal(await parent('address').inputValue(),'Test location');

  const modelDownload=page.waitForEvent('download');
  await click(parent('save'));
  const modelText=fs.readFileSync(await (await modelDownload).path(),'utf8');
  assert.ok(!modelText.includes(token)&&!modelText.includes('google-test'));
  const model=JSON.parse(modelText);
  assert.equal(model.ui.view,'three');
  assert.equal(model.outlines.length,1);
  assert.deepEqual(model.outlines[0].points,JSON.parse(saved).outlines[0].points);
  assert.equal(model.faces.length,planes);
  assert.equal(model.building.parts[0].wallHeight,11);
  assert.ok(model.faces.every(f=>f.pitch===5.5));
  assert.ok(model.faces.some(face=>face.edges.includes('Hip')));
  assert.deepEqual(model.building.parts[0].roofFaceIds,model.faces.map(face=>face.id));
  await click(parent('undo'));
  await assertBlank();

  // An empty planner opens the guide directly. Replacing that guide with
  // the complete model still requires the original confirmation step.
  await parent('fileInput').setInputFiles({name:'mock-guide.json',mimeType:'application/json',buffer:Buffer.from(saved)});
  await parent('saveStatus').filter({hasText:'Project opened'}).waitFor({state:'attached'});
  assert.equal(await parent('replacementPrompt').count(),0);
  assert.equal(await parent('outlineCount').textContent(),'1');
  assert.equal(await parent('count').textContent(),'0');
  await parent('fileInput').setInputFiles({name:'mock-aerial.json',mimeType:'application/json',buffer:Buffer.from(modelText)});
  await click(parent('replacementPrompt').getByRole('button',{name:'Open project'}));
  await parent('saveStatus').filter({hasText:'Project opened'}).waitFor({state:'attached'});
  await parent('three').waitFor({state:'visible'});
  assert.equal(Number(await parent('count').textContent()),planes);
  assert.equal(await parent('outlineCount').textContent(),'1');
  assert.equal(await parent('address').inputValue(),'Test location');
  assert.equal(loads,3);
  assert.equal(sawKeyElsewhere,false);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(mobile?'Mobile':'Desktop','PASS blank startup, auth, retry, address, section comparison, guide, Build 3D, save, Undo, reopen, disconnect and key isolation.');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,750));process.exitCode=1});
