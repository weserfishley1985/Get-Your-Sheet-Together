import {guessWall,photoRatio,projectOpenings,scanWall} from './photo-openings.mjs';
import {streetViewURL,wallChoices,wallTransform} from './facade-geometry.mjs';
import {buildPhotoHouse} from './photo-house.mjs';
import {parseProject} from './project.mjs';

const id=name=>document.getElementById(name);
const sides=['Front','Right','Back','Left'];
const types=['Window','Door','Garage door'];
const decimal=n=>Math.round(n*100)/100;
const shell=`<div id="photoBuilder">
<div class="ph-top">
 <label>Build on<select id="phMode"><option value="current">Current model</option><option value="new">New rectangular house</option></select></label>
 <button id="phChoose" type="button" class="primary">Choose photos</button>
 <input id="phFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
 <span class="ph-note">Up to 8 JPEG, PNG or WebP photos, 24 MB each. Processed on this device.</span>
</div>
<div id="phNew" hidden>
 <div class="ph-fields">
  <label>Eaves (ft)<input type="number" id="phHeight" step="any" value="9" min="1" max="200"></label>
  <label>Front (ft)<input type="number" id="phWidth" placeholder="Width" step="any" min="4" max="500"></label>
  <label>Side (ft)<input type="number" id="phDepth" placeholder="Depth" step="any" min="4" max="500"></label>
  <label>Roof shape<select id="phRoof"><option value="hip">Hip</option><option value="front-gable">Gable at front</option><option value="gable">Gable at sides</option><option value="flat">Flat</option></select></label>
  <label>Rise per 12<input type="number" id="phPitch" min="0" max="24" step="any" value="4"></label>
 </div>
 <p class="ph-note" id="phScale"></p>
</div>
<div id="phTabs" aria-label="Photo list"></div>
<div id="phBatch" class="ph-note" hidden>Check the wall for each photo. Changing the wall, frame or scale rescans affected photos and resets their edits.</div>
<div class="ph-body">
 <div class="ph-location">
  <label>Photo shows<select id="phWall"></select></label>
  <div id="phPlan"></div><div id="phSize"></div>
  <a id="phStreet" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">View in Google Street View ↗</a>
  <div id="phStreetHint" class="ph-note">View only. Opens the nearest available panorama for this side. No imagery is imported.</div>
  <label id="phReverseLabel"><input id="phReverse" type="checkbox"> Mirror placement</label>
  <p class="ph-note">Use photos you own or may analyze. Do not upload Street View images.</p>
 </div>
 <div class="ph-main">
  <div id="phEmpty"><svg viewBox="0 0 260 98" width="248" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 35 80 7h99l65 28ZM80 7 50 35M179 7l32 28M23 35V90H236V35M39 89V48H114V89M39 59h75M39 70h75M39 81h75M132 90V47h28v43M180 49h40v24h-40zM200 49v24"/></svg>
   <strong>One photo for each wall</strong>
   <p>Stand square to the wall. Include both corners, the eaves and the ground. Start with the front, then add the sides you have.</p>
   <button id="phStart" type="button">Select exterior photos</button>
  </div>
  <div id="phViewer" hidden>
   <canvas id="phPicture" aria-label="Wall photo with numbered corners and estimated openings"></canvas>
   <div id="phTools"><button id="phMark">Mark corners</button><button id="phFull">Use full photo</button><button id="phAuto">Auto frame</button><button id="phDrop">Remove photo</button></div>
   <div id="phNotice" role="status"></div>
  </div>
 </div>
</div>
<div id="phReview" hidden>
 <div class="ph-row"><strong>Check openings</strong><span class="ph-note">Feet from the left of the photo and above ground</span><button id="phAdd">+ Add missed opening</button></div>
 <div id="phRows"></div>
</div>
<div id="phBottom"><div><strong id="phTotal" aria-live="polite"></strong><div id="phError" role="alert"></div><div class="ph-note">Estimates only. Verify sizes before ordering. Undo restores the prior model.</div></div><button id="phApply" class="primary" disabled>Build 3D</button></div>
</div>`;

async function readPhoto(file){
 if(!file||!file.size||file.size>24*1024*1024)throw Error('Choose a photo up to 24 MB.');
 const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const prefix=String.fromCharCode(...header);
 if(!(header[0]===255&&header[1]===216||header[0]===137&&prefix.slice(1,4)==='PNG'||prefix.startsWith('RIFF')&&prefix.slice(8)==='WEBP')){
  throw Error('Choose a JPEG, PNG or WebP photo.');
 }
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
 try{
  if(bitmap.width*bitmap.height>56e6||Math.min(bitmap.width,bitmap.height)<80)throw Error('Use a clear photo between 80 pixels across and 56 megapixels.');
  const canvas=document.createElement('canvas'),s=Math.min(1,1700/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.round(bitmap.width*s);canvas.height=Math.round(bitmap.height*s);
  const g=canvas.getContext('2d',{willReadFrequently:true});
  g.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return g.getImageData(0,0,canvas.width,canvas.height);
 }finally{bitmap.close();}
}

function planDiagram(choices,index,select){
 const plan=id('phPlan');plan.replaceChildren();
 const vertices=choices.flatMap(c=>[c.wall.a,c.wall.b]);
 if(!vertices.length)return;
 const xs=vertices.map(v=>v.x),ys=vertices.map(v=>v.y);
 const x1=Math.min(...xs),y1=Math.min(...ys),dx=Math.max(...xs)-x1,dy=Math.max(...ys)-y1;
 const s=Math.min(183/(dx||.01),119/(dy||.01));
 const xy=p=>[110+(p.x-x1-dx/2)*s,83-(p.y-y1-dy/2)*s];
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 220 168');svg.setAttribute('aria-label','Wall plan, north up');
 plan.append(svg);
 const add=(tag,props,text)=>{
  const el=document.createElementNS(svg.namespaceURI,tag);
  for(const k in props)el.setAttribute(k,props[k]);
  if(text)el.textContent=text;
  svg.append(el);return el;
 };
 add('text',{x:8,y:16,fill:'#a2bdd0','font-size':12},'N ↑');
 const lines=choices.map(({wall},i)=>{
  const [x1,y1]=xy(wall.a),[x2,y2]=xy(wall.b);
  const pos={x1,y1,x2,y2};
  add('line',{...pos,stroke:i===index?'#5de0fc':'#6686a1','stroke-width':i===index?5:2});
  return pos;
 });
 lines.forEach((l,i)=>{
  const hit=add('line',{...l,stroke:'transparent','stroke-width':12,cursor:'pointer'});
  hit.onclick=()=>select(i);
 });
 const a=lines[index];
 if(a){
  const x=(a.x1+a.x2)/2,y=(a.y1+a.y2)/2;
  add('circle',{cx:x,cy:y,r:11,fill:'#5de0fc'});
  add('text',{x,y:y+4,fill:'#041926','font-size':11,'text-anchor':'middle','font-weight':700},String(index+1));
 }
}

export function setupPhotoBuilder({getState,canStart,showDialog,center,confirmReplace,commit,isSample}){
 const button=document.createElement('button');
 button.id='buildFromPhotos';button.textContent='Build from photos';
 button.title='Detect windows and doors from your exterior photos';
 function place(){
  const pdf=id('buildFromPdf');
  if(pdf)pdf.after(button);else id('wallEditor').after(button);
 }
 place();matchMedia('(max-width:880px)').addEventListener('change',place);
 button.onclick=()=>{
  if(!canStart())return;
  const original=getState(),current=wallChoices(original);
  showDialog('Build from photos',shell);
  const root=id('photoBuilder'),dialog=id('dialog');
  dialog.scrollTop=0;
  root.addEventListener('keydown',event=>event.stopPropagation());
  let photos=[],active=0,selected=0,busy=false,alive=true;
  const photo=()=>photos[active],fresh=()=>id('phMode').value==='new';
  const value=k=>Number(id(k).value);
  const known={phWidth:false,phDepth:false};
  const error=msg=>{id('phError').textContent=msg;};
  const full=m=>[{x:0,y:0},{x:m.width,y:0},{x:m.width,y:m.height},{x:0,y:m.height}];
  const setting=()=>({width:value('phWidth'),depth:value('phDepth'),wallHeight:value('phHeight'),pitch:id('phRoof').value==='flat'?0:value('phPitch'),roof:id('phRoof').value,center:center()});
  const wallNumber=()=>photo()?.wall??selected;
  const dimensions=i=>fresh()?{width:value(i%2?'phDepth':'phWidth'),height:value('phHeight')}:{width:current[i].wall.widthFeet,height:current[i].wall.height};
  const canUse=()=>alive&&root.isConnected&&dialog.open;
  dialog.addEventListener('close',()=>{
   alive=false;photos=[];
   if(root.isConnected){id('phPicture').width=0;root.remove();}
  },{once:true});
  if(!current.length)id('phMode').options[0].disabled=true;
  id('phMode').value=!current.length||isSample()?'new':'current';
  function scale(){
   if(!fresh())return;
   const hints=[];
   for(const [parity,k] of ['phWidth','phDepth'].entries()){
    if(known[k])continue;
    const match=photos.find(p=>p.wall%2===parity&&photoRatio(p.corners));
    const estimate=match?Math.round(photoRatio(match.corners)*value('phHeight')*10)/10:0;
    id(k).value=estimate>=4&&estimate<=500?estimate:'';
    if(id(k).value)hints.push(parity?'side':'front');
   }
   id('phScale').textContent=(hints.length?'Estimated '+hints.join(' and ')+' from photo proportions. ':'')+
    'Set a known eave height for scale and check both lengths. Front faces south at map center. Roof shape and pitch are your inputs.';
  }
  function scan(p){
   p.rows=[];p.scanned=false;p.message='';
   const {width,height}=dimensions(p.wall);
   if(p.corners.length!==4)return;
   if(!(width>0&&height>0)){p.message='Enter the wall length and eave height to scan.';return;}
   try{
    p.rows=scanWall(p.image,p.corners,width,height).rows;
    p.scanned=true;
   }catch(err){p.message=err.message;}
  }
  function refreshScans(force=null){
   scale();
   photos.forEach(p=>{
    const spec=JSON.stringify([fresh(),p.wall,dimensions(p.wall),p.corners]);
    if(spec!==p.signature||p===force){p.signature=spec;scan(p);}
   });
  }
  function draw(){
   const p=photo();if(!p)return;
   const canvas=id('phPicture'),ctx=canvas.getContext('2d'),{width:w,height:h}=p.image;
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   ctx.putImageData(p.image,0,0);
   const scale=Math.max(1,w/520);
   ctx.lineWidth=scale*2;ctx.lineJoin='round';
   function trace(points,color,fill=false){
    ctx.beginPath();points.forEach(q=>ctx.lineTo(q.x,q.y));
    if(points.length===4)ctx.closePath();
    if(fill){ctx.fillStyle=color+'30';ctx.fill();}
    ctx.strokeStyle=color;ctx.stroke();
   }
   function badge(q,n,color){
    const x=Math.min(w-11*scale,Math.max(11*scale,q.x)),y=Math.min(h-11*scale,Math.max(11*scale,q.y));
    ctx.beginPath();ctx.arc(x,y,10*scale,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    ctx.fillStyle='#031920';ctx.font='bold '+12*scale+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(n,x,y);
   }
   trace(p.corners,'#ffda6b');
   p.corners.forEach((q,i)=>badge(q,['A','B','C','D'][i],'#ffda6b'));
   if(!p.scanned)return;
   const t=wallTransform(p.corners,w,h),{width,height}=dimensions(p.wall);
   const toPhoto=(x,y)=>{
    const u=x/width,v=1-y/height,d=1+t.g*u+t.h*v;
    return {x:(t.ax*u+t.bx*v+t.cx)/d,y:(t.ay*u+t.by*v+t.cy)/d};
   };
   p.rows.forEach((r,i)=>{
    if(!r.include||![r.offset,r.sill,r.width,r.height].every(Number.isFinite))return;
    const l=r.offset,a=r.sill,b=l+r.width,c=a+r.height;
    if(l<0||a<0||b>width+.05||c>height+.05||b<=l||c<=a)return;
    trace([toPhoto(l,c),toPhoto(b,c),toPhoto(b,a),toPhoto(l,a)],'#4fe4ff',true);
    badge(toPhoto((l+b)/2,(a+c)/2),i+1,'#4fe4ff');
   });
  }
  function totals(){
   const n=photos.reduce((sum,p)=>sum+p.rows.filter(r=>r.include).length,0);
   for(const [i,tab] of Array.from(id('phTabs').children).entries()){
    if(photos[i]?.scanned)tab.textContent=tab.textContent.split(' · ').slice(0,2).join(' · ')+' · '+photos[i].rows.filter(r=>r.include).length;
   }
   id('phTotal').textContent=photos.length?photos.length+' photo'+(photos.length===1?'':'s')+' · '+n+' opening'+(n===1?'':'s')+' selected':'Select a house photo to begin';
   id('phApply').textContent=fresh()?'Build 3D house':'Add to 3D model';
   id('phApply').disabled=busy||!photos.length||(fresh()?!(value('phWidth')&&value('phDepth')):!n)||photos.some(p=>!p.scanned);
   if(!busy){
    if(fresh()&&photos.length&&!(value('phWidth')&&value('phDepth')))error('Enter the width and depth or add a matching side photo.');
    else if(photos.some(p=>!p.scanned))error('Check the wall corners for each photo.');
    else error('');
   }
  }
  function reviewRows(){
   const p=photo(),target=id('phRows');
   target.replaceChildren();
   id('phReview').hidden=!p?.scanned;
   if(!p?.scanned)return;
   p.rows.forEach((row,i)=>{
    const entry=document.createElement('div');entry.className='ph-entry';
    const check=document.createElement('input');check.type='checkbox';check.checked=row.include;
    check.setAttribute('aria-label','Include opening '+(i+1));
    const num=document.createElement('label');num.append(check,' '+(i+1));entry.append(num);
    const kind=document.createElement('select');
    for(const type of types)kind.add(new Option(type,type));
    kind.value=row.kind;
    const label=document.createElement('label');label.append('Opening',kind);entry.append(label);
    const update=()=>{entry.classList.toggle('unused',!row.include);draw();totals();};
    check.onchange=()=>{row.include=check.checked;update();};
    kind.onchange=()=>{row.kind=kind.value;update();};
    entry.classList.toggle('unused',!row.include);
    for(const [key,name] of [['offset','From left'],['width','Width'],['height','Height'],['sill','Sill']]){
     const label=document.createElement('label'),input=document.createElement('input');
     input.type='number';input.step='any';input.min=key==='width'||key==='height'?'.01':'0';
     input.value=Number.isFinite(row[key])?row[key]:'';
     input.oninput=()=>{row[key]=input.valueAsNumber;update();};
     label.append(name,input);entry.append(label);
    }
    target.append(entry);
   });
  }
  function show(){
   const p=photo(),n=wallNumber(),isNew=fresh();
   id('phNew').hidden=!isNew;
   id('phWall').replaceChildren(...(isNew?sides:current.map(w=>w.label)).map((label,i)=>new Option(label,String(i))));
   id('phWall').value=String(n);
   id('phStreet').hidden=id('phStreetHint').hidden=isNew;
   id('phReverseLabel').hidden=!p;
   id('phReverse').checked=!!p?.flip;
   const dim=dimensions(n);
   id('phSize').textContent=dim.width&&dim.height?decimal(dim.width)+' × '+decimal(dim.height)+' ft to the eave':'Enter dimensions above';
   const d=value('phDepth')&&value('phWidth')?value('phDepth')/value('phWidth'):.62;
   const plan=isNew?[[0,0],[1,0],[1,d],[0,d]].map(([x,y],i,arr)=>({
    wall:{a:{x,y},b:{x:arr[(i+1)%4][0],y:arr[(i+1)%4][1]}}
   })):current;
   planDiagram(plan,n,selectWall);
   if(!isNew)id('phStreet').href=streetViewURL(current[n]);
   else id('phStreet').removeAttribute('href');
   id('phBatch').hidden=!p;
   id('phEmpty').hidden=!!p;
   id('phViewer').hidden=!p;
   id('phTabs').replaceChildren(...photos.map((q,i)=>{
    const b=document.createElement('button');
    b.textContent=(i+1)+' · '+(isNew?sides[q.wall]:'Wall '+(q.wall+1))+' · '+(q.scanned?q.rows.filter(r=>r.include).length:'Check');
    b.setAttribute('aria-pressed',String(i===active));
    b.onclick=()=>{active=i;show();};
    return b;
   }));
   if(p){
    const next=['upper left at the eave','upper right at the eave','lower right at ground','lower left at ground'][p.corners.length];
    id('phNotice').textContent=p.message||(next?'Tap the '+next+' corner of this wall.':
     (p.rows.length?'Check the blue openings. ':'No clear openings found. ')+'Yellow marks the wall. Mark corners to correct it.');
    draw();
   }
   reviewRows();totals();
  }
  function selectWall(i){
   if(busy)return;
   selected=i;
   if(photo()){photo().wall=i;photo().flip=false;}
   refreshScans();show();
  }
  id('phWall').onchange=e=>selectWall(Number(e.target.value));
  id('phReverse').onchange=e=>{if(photo())photo().flip=e.target.checked;};
  id('phMode').onchange=()=>{
   selected=0;photos.forEach((p,i)=>{p.wall=i%(fresh()?4:current.length);p.flip=false;});
   refreshScans();show();
  };
  for(const key of ['phHeight','phWidth','phDepth']){
   id(key).oninput=()=>{if(fresh())totals();};
   id(key).onchange=()=>{
    if(key!=='phHeight')known[key]=!!id(key).value;
    refreshScans();show();
   };
  }
  id('phRoof').onchange=()=>{id('phPitch').disabled=id('phRoof').value==='flat';};
  const canvas=id('phPicture');
  canvas.onclick=event=>{
   const p=photo();if(!p||p.corners.length>=4)return;
   const bounds=canvas.getBoundingClientRect();
   p.corners.push({x:(event.clientX-bounds.left)*canvas.width/bounds.width,
    y:(event.clientY-bounds.top)*canvas.height/bounds.height});
   refreshScans();show();
  };
  const mark=fn=>{if(photo()){photo().corners=fn(photo().image)||[];refreshScans(photo());show();}};
  id('phMark').onclick=()=>mark(()=>[]);
  id('phFull').onclick=()=>mark(full);
  id('phAuto').onclick=()=>mark(guessWall);
  id('phDrop').onclick=()=>{photos.splice(active,1);active=Math.max(0,active-1);refreshScans();show();};
  id('phAdd').onclick=()=>{
   if(!photo()?.scanned||photo().rows.length>=50)return;
   photo().rows.push({kind:'Window',width:3,height:3,sill:3,offset:0,include:true});
   reviewRows();draw();totals();id('phRows').lastElementChild.scrollIntoView({block:'nearest'});
  };
  async function load(files){
   if(busy||!files.length)return;
   if(photos.length+files.length>8){error('Choose up to eight photos in total.');return;}
   busy=true;totals();id('phChoose').disabled=true;id('phMode').disabled=true;
   id('phTotal').textContent='Reading wall photos on your device…';
   const adding=[];
   try{
    for(const file of files){
     const image=await readPhoto(file);
     if(!canUse())return;
     const start=photos.length?photos.at(-1).wall+1:selected;
     const wall=(start+adding.length)%(fresh()?4:current.length);
     const dim=dimensions(wall);
     const fit=dim.width&&dim.height&&Math.abs(image.width/image.height/(dim.width/dim.height)-1)<.035;
     const corners=guessWall(image)||(fit?full(image):[]);
     adding.push({wall,image,corners,rows:[],flip:false});
    }
    active=photos.length;photos.push(...adding);
    refreshScans();busy=false;show();
   }catch(err){
    if(canUse()){busy=false;totals();error('Could not read these photos. '+err.message);}
   }finally{
    if(canUse()){busy=false;id('phChoose').disabled=false;id('phMode').disabled=false;}
   }
  }
  id('phChoose').onclick=id('phStart').onclick=()=>id('phFiles').click();
  id('phFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';void load(files);};
  root.ondragover=e=>{e.preventDefault();e.stopPropagation();};
  root.ondrop=e=>{e.preventDefault();e.stopPropagation();void load([...e.dataTransfer.files]);};
  id('phApply').onclick=async()=>{
   if(busy||!canUse())return;
   try{
    if(getState()!==original)throw Error('The project changed. Reopen the photo builder.');
    const isNew=fresh();
    if(isNew&&id('phRoof').value!=='flat'&&!id('phPitch').value)throw Error('Enter a roof pitch.');
    const target=isNew?buildPhotoHouse(setting()):original;
    const choices=wallChoices(target);
    const batch=photos.map(p=>({wallId:choices[p.wall].wall.id,rows:p.rows.map(r=>({...r,mirror:p.flip}))}));
    const added=projectOpenings(target,batch);
    if(!isNew&&!added.length)throw Error('Select an opening to add.');
    const note='Photo openings are estimates. Check locations, dimensions and wall cuts before ordering.';
    const prev=target.quote.notes||'';
    const notes=prev.includes(note)||!added.length?prev:(prev+' '+note).trim();
    if(notes.length>5000)throw Error('Shorten the project notes before adding openings.');
    const candidate=parseProject({...target,quote:{...target.quote,notes},wallOpenings:[...(target.wallOpenings||[]),...added]});
    if(isNew&&!isSample()&&(current.length||original.faces.length||original.outlines.length||original.address||original.quote.projectName||original.quote.notes)){
     if(!await confirmReplace('Start a new photo house? The open model will be replaced. Undo will restore it.','Build new house'))return;
    }
    if(!canUse()||getState()!==original)return;
    const bearing=choices[photos[0].wall].bearing;
    dialog.close();
    commit(candidate,added.length,bearing,isNew);
   }catch(err){error(err.message);}
  };
  scale();show();
 };
}

