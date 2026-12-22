// Read coordinated CAD sheets in displayed page points. Only printed values
// become measurements. Spacing, plotted scale and schedules corroborate them.
const floorTitle = /^(?:(?:MAIN|FIRST|GROUND|1ST) )?FLOOR PLAN$/;
const viewTitle = /^(FRONT|REAR|NORTH|SOUTH|WEST|EAST) (?:EXTERIOR )?ELEVATION$/;
const roofTitle = /^ROOF (?:FRAMING )?PLAN$/;
const areaLabel = /^(LIVING AREA|HEATED AREA|CONDITIONED AREA|(?:\d+-CAR )?GARAGE|ENCLOSED AREA|BUILDING FOOTPRINT)\s*:?\s*(.*)$/;
const distinct = values => [...new Set(values)];
const printed = n => Number(n.toFixed(4));

export function linesOn(page) {
  if(page.raster)return []; // Pixel counts have no reliable paper scale.
  return page.lines.filter(l => typeof l.text==='string' && l.text.length<=128 &&
    [l.x,l.y,l.height].every(Number.isFinite) && l.height>0 && (l.axis==='x'||l.axis==='y'))
    .map(l => ({...l, text:l.text.trim().toUpperCase().replace(/[′’‘]/g,"'").replace(/[″“”]/g,'"')
      .replace(/[–—−]/g,'-').replace(/\s+/g,' ')}));
}

// One architectural scale per view sheet, in paper points per building foot.
export function drawingScale(lines) {
  const scales=[];
  for(const l of lines) {
    const m=/^(?:SCALE\s*:?\s*)?(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*"\s*=\s*1\s*'(?:\s*-?\s*0\s*")?$/.exec(l.text);
    const ratio=/^SCALE\s*:?\s*1\s*:\s*(\d+(?:\.\d+)?)$/.exec(l.text);
    if(ratio)scales.push(864/Number(ratio[1]));
    if(m)scales.push(72*Number(m[1])/Number(m[2]||1));
  }
  const [scale,...other]=distinct(scales);
  return !other.length && scale>=1 && scale<=144 ? scale : null;
}

function dimensions(lines) {
  const result=[];
  for(const line of lines) {
    const m=/^(\d{1,3}(?:\.\d+)?)\s*'(?:\s*-?\s*(\d{1,2}(?:\.\d+)?)\s*")?$/.exec(line.text);
    if(!m || Number(m[2])>=12 || (m[2] && m[1].includes('.')))continue;
    const ft=Number(m[1])+Number(m[2]||0)/12;
    if(ft<=0 || ft>500)continue;
    const half=Number.isFinite(line.right)?(line.right-line.x)/2:0;
    // Conventional vertical CAD lettering runs from bottom to top.
    const [pos,lane]=line.axis==='x'?[line.x+half,line.y]:[line.y-half,line.x];
    result.push({ft,pos,lane,h:line.height,axis:line.axis});
  }
  return result;
}

// A total floor area may include open porches. Only use explicit enclosure
// labels, or an independently itemized living area plus attached garage.
function enclosedArea(lines) {
  const amounts={};
  let labels=0;
  for(const l of lines) {
    const part=areaLabel.exec(l.text);
    if(!part || l.axis!=='x')continue;
    if(++labels>32)return null;
    const items=part[2]?[part[2]]:lines.filter(x=>x.axis==='x' && x.x>l.x &&
      x.x-l.x<24*l.height && Math.abs(x.y-l.y)<.4*l.height).map(x=>x.text);
    for(const str of items) {
      const m=/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:SF|SQ\.?\s*FT\.?|FT²)$/.exec(str);
      if(!m)continue;
      const key=/GARAGE/.test(part[1])?'garage':/ENCLOSED|FOOTPRINT/.test(part[1])?'area':'living';
      const area=Number(m[1].replace(/,/g,''));
      if(!area || area>250000 || amounts[key]!==undefined)return null;
      amounts[key]=area;
    }
  }
  const sum=amounts.living && amounts.living+(amounts.garage||0);
  if(amounts.area && sum && Math.abs(amounts.area-sum)>1)return null;
  return amounts.area||sum;
}

// Outside dimensions are repeated on opposite sides and center on the same
// span. A missing area table requires independent, balanced dimension chains.
function spans(dims,axis,scale) {
  const marks=dims.filter(m=>m.axis===axis);
  const spans=[];
  for(const m of marks) {
    if(m.ft<4)continue;
    const repeated=marks.filter(t=>t.ft===m.ft && Math.abs(t.pos-m.pos)<m.h);
    if(repeated.length<2 || repeated[0]!==m)continue;
    const min=Math.min(...repeated.map(t=>t.lane)),max=Math.max(...repeated.map(t=>t.lane));
    if(max-min<4*scale)continue;
    spans.push({...m,min,max});
  }
  return spans;
}

function chained(span,dims,scale) {
  const along=dims.filter(t=>t.axis===span.axis);
  // Look on each side for a three-segment run and its nearby overall dimension.
  const ends=[];
  for(const dir of [-1,1]) {
    const lane=dir<0?span.min:span.max;
    const row=along.filter(t=>Math.abs(t.lane-lane)<span.h*.5);
    const segment=sign=>row.filter(t=>Math.abs(t.pos-span.pos-sign*scale*(span.ft+t.ft)/2)<span.h);
    const left=segment(-1),right=segment(1);
    if(left.length!==1 || right.length!==1)return false;
    const a=left[0].ft,b=right[0].ft;
    const total=along.some(t=>Math.abs(t.ft-(a+span.ft+b))<1e-5 &&
      Math.abs(t.pos-span.pos-scale*(b-a)/2)<span.h &&
      (t.lane-lane)*dir>0 && (t.lane-lane)*dir<10*span.h);
    if(!total)return false;
    ends.push([a,b]);
  }
  return ends[0].every((v,i)=>v===ends[1][i]);
}

function footprint(lines,scale,dims) {
  const area=enclosedArea(lines);
  if(area===null)return null;
  const run=axis=>spans(dims,axis,scale).filter(s=>area || chained(s,dims,scale));
  const across=run('x'),along=run('y');
  const brackets=(axis,span)=>axis.min<=span.pos-span.ft*scale/2+span.h &&
    axis.max>=span.pos+span.ft*scale/2-span.h;
  const options=[];
  for(const w of across)for(const d of along) {
    if(!brackets(w,d)||!brackets(d,w))continue;
    if(area && Math.abs(w.ft*d.ft-area)>1)continue; // Two independently rounded SF labels.
    options.push({width:w.ft,depth:d.ft,center:d.pos,area});
  }
  return options.length===1?options[0]:null;
}

// Locate the printed wall height between the explicit floor and ceiling
// datums. Exclude door heights and overall ridge heights from consideration.
function elevationHeights(lines,scale,dims) {
  const captions=lines.filter(l=>l.axis==='x'&&viewTitle.test(l.text));
  if(captions.length>16)return {};
  const result={};
  for(const title of captions) {
    const label=viewTitle.exec(title.text)[1];
    if(result[label]!==undefined)return {};
    const floors=lines.filter(l=>/^FLOOR (?:LVL\.?|LEVEL)$/.test(l.text) &&
      l.y<title.y && title.y-l.y<8*title.height);
    if(floors.length!==1)continue;
    const floor=floors[0];
    const ceilings=lines.filter(l=>/^CEILING (?:LVL\.?|LEVEL)$/.test(l.text) &&
      Math.abs(l.x-floor.x)<3*floor.height && l.y<floor.y &&
      !captions.some(c=>l.y<c.y&&c.y<floor.y));
    if(ceilings.length!==1)continue;
    const delta=floor.y-ceilings[0].y;
    const values=distinct(dims.filter(d=>d.axis==='y' && d.ft<=200 && d.ft>=1 &&
      Math.abs(d.ft*scale-delta)<scale/12 && Math.abs(d.pos-(floor.y-delta/2))<d.h*1.5).map(d=>d.ft));
    if(values.length===1)result[label]=values[0];
  }
  return result;
}

function frontDirection(floor) {
  const {lines,depth,center,scale}=floor;
  function side(name) {
    const label=new RegExp('^'+name+' (?:PATIO|PORCH|ENTRY|DECK)$');
    const marks=lines.filter(l=>label.test(l.text));
    const signs=distinct(marks.map(l=>Math.abs(l.y-center)<depth*scale*.4?0:Math.sign(l.y-center)));
    return signs.length===1?signs[0]:0;
  }
  const front=side('FRONT');
  return front && front===-side('REAR') ? (front>0?'South':'North') : null;
}

export function cadMeasurements(pages) {
  const values={},sources={},notes=[],result={values,sources,notes};
  const floors=[],views=[],pitches=[];
  for(const page of pages) {
    const lines=linesOn(page);
    if(lines.some(l=>roofTitle.test(l.text))) {
      for(const line of lines) {
        const m=/^(\d+(?:\.\d+)?)\s*[:/]\s*12$/.exec(line.text);
        if(m)pitches.push({value:Number(m[1]),page:page.number});
      }
    }
    const floor=lines.filter(l=>l.axis==='x'&&floorTitle.test(l.text)).length;
    const elevation=lines.some(l=>l.axis==='x'&&viewTitle.test(l.text));
    if(!floor&&!elevation)continue;
    const scale=drawingScale(lines);
    // Sheet directories often repeat view names without any dimensions.
    // Bound searches before attempting pairwise matching.
    if(!scale||lines.length>2500)continue;
    const dims=dimensions(lines);
    if(dims.length<2||dims.length>750)continue;
    if(floor>1 || (floor && floors.length))return result;
    if(floor)floors.push({page:page.number,scale,lines,...footprint(lines,scale,dims)});
    if(elevation)views.push({page:page.number,heights:elevationHeights(lines,scale,dims)});
  }
  if(!floors[0]?.width)return result;
  const f=floors[0];
  const basis=f.area?f.area+' sq ft of enclosed floor area':'matching dimension chains';
  values.width=f.width;values.depth=f.depth;
  sources.width=sources.depth='Sheet '+f.page+' · Opposite dimensions show '+printed(f.width)+' × '+printed(f.depth)+' ft, checked against '+basis+'.';
  notes.push('Check the rectangular enclosure. Review roof overhangs, covered porches, canopies and openings separately.');
  if(pitches.length<2 || distinct(pitches.map(p=>p.value)).length!==1)return result;
  const pitch=pitches[0].value;
  if(!(pitch>0 && pitch<=24))return result;
  values.pitch=pitch;
  sources.pitch='Sheet '+pitches[0].page+' · Roof slope '+pitch+'/12.';
  const front=frontDirection(f);
  if(front)result.frontSide=front;
  const directions=[['NORTH','SOUTH','North','South',f.depth],['EAST','WEST','East','West',f.width]];
  if(front)directions.push(['FRONT','REAR',front,front==='South'?'North':'South',f.depth]);
  const pairs=[];
  for(const {page,heights} of views)for(const [a,b,first,second,run] of directions) {
    const firstHeight=heights[a],secondHeight=heights[b];
    if(!firstHeight||!secondHeight)continue;
    // Compare the reported change in height with a full-span rise to 1/4 inch.
    if(firstHeight===secondHeight || Math.abs(Math.abs(firstHeight-secondHeight)*12-run*pitch)>.25)return result;
    pairs.push({page,first,second,firstHeight,secondHeight,relative:a==='FRONT'});
  }
  if(pairs.length!==1)return result;
  const {page,first,second,firstHeight,secondHeight,relative}=pairs[0];
  values.roofType='shed';values.wallHeight=Math.min(firstHeight,secondHeight);
  values.downslope=firstHeight<secondHeight?first:second;
  sources.wallHeight=sources.roofType=sources.downslope='Sheet '+page+' · '+first+' wall '+printed(firstHeight)+' ft, '+second+' wall '+printed(secondHeight)+' ft. The height difference matches one slope at '+pitch+'/12.';
  if(relative)notes.push('Front and rear labels place the front at model '+front.toLowerCase()+'. Confirm orientation and the low eave against the elevations.');
  return result;
}
