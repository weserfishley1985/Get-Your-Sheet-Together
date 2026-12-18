// A dimensioned gable and four labelled exterior elevations can establish a
// scale without a floor plan. Check all four outlines before using that scale.
import {validateOpening} from './walls.mjs';
import {detectElevationOpenings} from './plan-contours.mjs';

const axis = side => side === 'South' || side === 'North' ? 'NS' : 'EW';
const near = (a,b,ratio) => Math.abs(a-b) <= ratio*Math.max(a,b);
const mean = values => values.reduce((sum,n)=>sum+n,0)/values.length;
const round = value => Math.round(value*1000)/1000;

function feet(text='') {
  const match = /^(\d+(?:\.\d+)?)\s*['’′](?:\s*-?\s*(\d+(?:\.\d+)?)\s*["”″])?$/.exec(text.trim());
  if (!match || Number(match[2]) >= 12) return null;
  return Number(match[1])+Number(match[2]||0)/12;
}

// Separate the two pitch-triangle numbers from height labels. The resulting
// pitch must also match the diagonal roof edges in both opposing views.
function pitches(lines) {
  const found = new Set();
  const twelves=lines.filter(line=>line.text.trim()==='12');
  if (twelves.length>30) return [];
  for (const line of lines) {
    const match = /^(\d+(?:\.\d+)?)\s*(?:(?:\/|:|in)\s*12)?$/i.exec(line.text.trim());
    const rise = Number(match?.[1]);
    if (!(rise>0 && rise<=24)) continue;
    if (match[1]!==match[0] || twelves.some(other => other!==line &&
        Math.abs(line.x-other.x)<8*line.height && Math.abs(line.y-other.y)<4*line.height)) found.add(rise);
  }
  return [...found];
}

function calibration(bands) {
  const candidates=[];
  for (const band of bands) {
    const labels=band.lines.map(l=>({...l,feet:feet(l.text)})).filter(l=>l.feet && l.feet<=500);
    if (labels.length<2 || labels.length>30) continue;
    const rises=pitches(band.lines);
    if (rises.length>1) return;
    for (const peak of labels) for (const eave of labels) {
      if (peak.feet<=eave.feet || eave.feet>200 || eave.y<=peak.y ||
          Math.min(Math.abs(eave.x-peak.x),Math.abs(eave.right-peak.right))>2*eave.height) continue;
      for (const pitch of rises) {
        const span=(peak.feet-eave.feet)*24/pitch;
        if (span>=4 && span<=500) candidates.push({band,peak,eave,pitch,span:round(span)});
      }
    }
  }
  const ref=candidates[0];
  if (!ref || !candidates.every(c=>axis(c.band.side)===axis(ref.band.side) && c.pitch===ref.pitch &&
      c.span===ref.span && c.eave.feet===ref.eave.feet)) return;
  return ref;
}

function bandsFor(pages,captionBelow) {
  const bands=[];
  for (const page of pages) {
    const labels=[];
    for (const line of page.lines) {
      const match=/^(north|east|south|west)\s+(?:exterior\s+)?elevation$/i.exec(line.text.trim());
      if (match) labels.push({...line,side:match[1][0].toUpperCase()+match[1].slice(1).toLowerCase()});
    }
    if (bands.length+labels.length>4) return [];
    labels.sort((a,b)=>a.y-b.y);
    for (const [i,line] of labels.entries()) {
      const previous=labels[i-1],next=labels[i+1];
      const start=captionBelow ? previous?.y||0 : line.y;
      const end=captionBelow ? line.y-line.height : next ? next.y-next.height : page.height;
      if (!(start>=0 && start<end && end<=page.height)) return [];
      const lines=page.lines.filter(l=>l.y>start && l.y<end);
      bands.push({page,side:line.side,start,end,lines,captionBelow});
    }
  }
  return bands;
}

function floors(ink,w,y0,y1) {
  const baselines=[];
  for (let y=y0; y<y1; y++) {
    let left=0;
    for (let x=0; x<=w; x++) {
      if (x<w && ink[y*w+x]) continue;
      if (x-left>w*.4) {
        const prev=baselines.at(-1);
        if (prev && prev.bottom===y-1 && Math.abs(prev.left-left)<.02*w && Math.abs(prev.right-x)<.02*w) {
          prev.bottom=y;
        } else baselines.push({left,right:x-1,top:y,bottom:y});
      }
      left=x+1;
    }
  }
  return baselines.filter(row=>row.bottom-row.top<.01*w);
}

// Score solid ink on each rake or the eave at once, with a one-pixel
// tolerance for the rasterization of a diagonal. Reject partial outlines.
function roofLine(ink,w,row,start,pitch) {
  const width=row.right-row.left, rise=width*pitch/24;
  const shifts=[];
  for (let i=1; i<80; i++) {
    const dx=Math.round(width*i/80);
    shifts.push(row.left+dx-w*Math.round(Math.min(dx,width-dx)*pitch/12));
  }
  let best=0, first=0, last=0;
  for (let y=Math.floor(row.top-width*.025); y>start+rise; y--) {
    let score=0;
    for (const shift of shifts) {
      const k=y*w+shift;
      if (ink[k]) score+=2;
      else if (ink[k-w]||ink[k+w]) score++;
    }
    if (score>best) {
      best=score;
      first=last=y;
    } else if (score===best && y===last-1) last=y;
    else if (best===2*shifts.length && y<last-1) break;
  }
  if (best>=shifts.length*1.65) return (first+last)/2;
}

function corner(ink,w,x,start,end,radius) {
  // Some extension lines project a few pixels past the actual wall.
  for (let d=0; d<=radius; d++) for (const col of [x+d,x-d]) {
    if (col<0 || col>=w) continue;
    let count=0;
    for (let y=Math.ceil(start); y<=end; y++) count+=ink[y*w+col];
    if (count>(end-start)*.94) return col;
  }
}

function outline(ink,w,scale,band,ref) {
  const gable=axis(band.side)===axis(ref.band.side);
  const start=Math.ceil(band.start*scale), end=Math.floor(band.end*scale);
  const rows=floors(ink,w,start,end);
  if (rows.length>30) return;
  // Start with the baseline closest to the caption, to avoid photographs,
  // title blocks and drawing frames further up or down the same sheet.
  for (const row of band.captionBelow?rows.reverse():rows) {
    const floor=(row.top+row.bottom)/2;
    const top=roofLine(ink,w,row,start,gable?ref.pitch:0);
    if (top===undefined || floor-top<24) continue;
    const radius=Math.ceil((row.right-row.left)*.02);
    const left=corner(ink,w,row.left,top,floor,radius);
    const right=corner(ink,w,row.right,top,floor,radius);
    if (left===undefined || right===undefined) continue;
    const span=ref.eave.feet*(right-left)/(floor-top);
    if (span<4*.975 || span>500*1.025 || (gable && !near(span,ref.span,.035))) continue;
    if (ref.band===band) {
      const peak=top-(right-left)*ref.pitch/24;
      const aligned=(line,y)=>Math.abs(line.y-line.height/2-y/scale)<1.6*line.height &&
          (line.right*scale<=left+radius || line.x*scale>=right-radius);
      if (!aligned(ref.peak,peak) || !aligned(ref.eave,top)) continue;
    }
    return {band,gable,span,left,right,top,floor,scale};
  }
}

// A row of measurement arrows can corroborate the scaled eave length.
// Match every midpoint against its span so isolated callouts do not count.
function chain(view) {
  const {band,scale,left,right,top,floor}=view;
  const marks=(band.page.annotations||[]).filter(mark=>mark.type==='Line' && feet(mark.text) &&
      mark.width>mark.height && mark.y>band.start && mark.y<band.end &&
      (mark.y*scale<top || mark.y*scale>floor)).sort((a,b)=>a.x-b.x);
  if (!marks.length || !marks.every(mark=>Math.abs(mark.y-marks[0].y)<.3*mark.height)) return;
  const total=marks.reduce((sum,mark)=>sum+feet(mark.text),0);
  let start=0;
  for (const mark of marks) {
    const length=feet(mark.text);
    const center=((mark.x+mark.width/2)*scale-left)/(right-left);
    if (Math.abs(center-(start+length/2)/total)>.02 ||
        Math.abs(mark.width*scale/(right-left)-length/total)>.05) return;
    start+=length;
  }
  return total;
}

function proposedOpenings(view,span,height,notes) {
  const {side,page}=view.band;
  const proposals=detectElevationOpenings(view.image,{side,span,height});
  const rows=[];
  const inch=n=>Math.round(n*12)/12;
  for (const p of proposals) {
    const row={kind:p.kind,side,offset:inch(p.offset),width:inch(p.width),height:inch(p.height),sill:inch(p.sill),
      source:'Sheet '+page.number+' · '+side+' elevation · scaled outline, verify dimensions.'};
    try { validateOpening({widthFeet:span,height},row,rows); }
    catch { continue; }
    rows.push(row);
  }
  if (rows.length<proposals.length) notes.push('Check '+side+' openings. Some outlines overlap or extend beyond the wall.');
  else if (!rows.length) notes.push('Check the '+side+' elevation. No openings were detected.');
  return rows;
}

async function match(doc,bands,ref) {
  const views=[];
  for (const page of new Set(bands.map(b=>b.page))) {
    const canvas=document.createElement('canvas');
    const {scale,width,height}=await doc.renderPage(page.number,canvas,{markup:false});
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const {data}=ctx.getImageData(0,0,width,height);
    const ink=new Uint8Array(width*height);
    for (let i=0; i<ink.length; i++) {
      const j=i*4;
      ink[i]=data[j]<108 && data[j+1]<108 && data[j+2]<108 && data[j+3]>200;
    }
    for (const band of bands.filter(b=>b.page===page)) {
      const view=outline(ink,width,scale,band,ref);
      if (!view) return;
      view.image=ctx.getImageData(view.left,Math.round(view.top),view.right-view.left,Math.round(view.floor)-Math.round(view.top));
      views.push(view);
    }
    canvas.width=canvas.height=1;
  }
  const runs=views.filter(v=>!v.gable);
  if (!near(runs[0].span,runs[1].span,.025)) return;
  const measured=mean(runs.map(v=>v.span));
  const chains=runs.map(chain).filter(Boolean);
  if (chains.some(n=>!near(n,measured,.025))) return;
  if (chains.length===2 && !near(chains[0],chains[1],.01)) return;
  const length=Math.round(chains.length?mean(chains):measured);
  if (length<4 || length>500) return;
  const ridge=axis(ref.band.side), wallHeight=ref.eave.feet;
  const [width,depth]=ridge==='NS'?[ref.span,length]:[length,ref.span];
  const values={width,depth,roofType:'gable',wallHeight,pitch:ref.pitch,ridge};
  const warnings=[];
  const openings=views.flatMap(v=>proposedOpenings(v,v.gable?ref.span:length,wallHeight,warnings));
  if (openings.length>200) return;
  const reference='Sheet '+ref.band.page.number+' · '+ref.band.side+' elevation';
  const shape=reference+' · Opposing gable outlines match the printed pitch.';
  const spanSource=reference+' · '+ref.eave.text+' eave, '+ref.peak.text+' peak and '+ref.pitch+'/12 pitch give a '+ref.span+' ft gable span.';
  const estimates=runs.map(v=>'Sheet '+v.band.page.number+' · '+v.band.side+' view').join(' and ');
  const lengthSource=estimates+' scale to about '+Math.round(measured)+' ft.'+
    (chains.length?' Dimension marks total '+round(mean(chains))+' ft.':'')+' Verify the estimated '+length+' ft length.';
  const sources={
    width:ridge==='NS'?spanSource:lengthSource,depth:ridge==='NS'?lengthSource:spanSource,
    roofType:shape,ridge:shape,wallHeight:reference+' · Printed eave height.',
    pitch:reference+' · Pitch label matches both gable outlines.'
  };
  const notes=[spanSource,lengthSource,
    'Check the scaled openings ('+openings.length+') against the original elevations.'+
      (views.some(v=>v.band.page.annotations?.length)?' Markup edits to openings were not applied.':''), ...warnings
  ];
  const registrations=views.map(v=>({number:v.band.page.number,side:v.band.side,
    x:v.left/v.scale,y:v.floor/v.scale,scale:(v.right-v.left)/v.scale/(v.gable?ref.span:length)}));
  return {values,sources,openings,notes,views:registrations,complete:!warnings.length};
}

export async function detectElevations(doc) {
  const empty={values:{},sources:{},openings:[],notes:[],complete:false};
  if (typeof document==='undefined' || !doc.renderPage) return empty;
  for (const captionBelow of [true,false]) {
    const bands=bandsFor(doc.pages,captionBelow);
    if (bands.length!==4 || new Set(bands.map(b=>b.side)).size!==4) break;
    const ref=calibration(bands);
    if (!ref) continue;
    const result=await match(doc,bands,ref);
    if (result) return result;
  }
  return empty;
}
