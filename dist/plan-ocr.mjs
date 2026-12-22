// Printed English labels on scanned sheets. The script, worker, WASM and language data
// come from this site. Tesseract receives a canvas, never a URL or the user's file.
let loader;
const maxSheets = 16;
const maxPixels = 6200000;
const timeout = 'OCR time limit';

function engine(base) {
  if (!loader) loader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const failed = () => {
      clearTimeout(timer);
      script.remove();
      reject(Error('Scan reader unavailable'));
    };
    const timer = setTimeout(failed, 15000);
    script.src = base + 'tesseract.min.js';
    script.onerror = failed;
    script.onload = () => {
      clearTimeout(timer);
      if (globalThis.Tesseract?.createWorker) resolve(globalThis.Tesseract);
      else failed();
    };
    document.head.appendChild(script);
  }).catch(error => { loader = null; throw error; });
  return loader;
}

async function bounded(task, ms, signal) {
  signal?.throwIfAborted();
  let timer, abort;
  const stop = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(timeout)), ms);
    abort = () => reject(signal.reason);
    signal?.addEventListener('abort', abort, {once:true});
  });
  try { return await Promise.race([task, stop]); }
  finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function needsLabels(page) {
  if (page.dxf || page.ocr || /\.dxf$/i.test(page.sourceFile || '')) return false;
  if (page.raster) return true;
  // A page number, title or stamp alone is not a usable PDF text layer.
  const lines = page.lines.filter(line => /[a-z\d]/i.test(line.text));
  return lines.length < 8 && lines.reduce((n, line) => n + line.text.length, 0) < 240;
}

function labels(tsv, page, canvas) {
  if (typeof tsv !== 'string' || tsv.length > 1500000) throw Error('Too many OCR words');
  const sx = page.width / canvas.width, sy = page.height / canvas.height;
  const lines = [], retry = [];
  let discarded = 0, row, words = [];
  function flush() {
    if (!words.length) return;
    const text = words.map(w => w.text).join(' ');
    const confidence = Math.round(words.reduce((sum, w) => sum + w.score, 0) / words.length);
    // Keep or reject a whole line. Removing an uncertain digit can change the measurement.
    const uncertain = words.some(w => w.score < (/\d/.test(w.text) ? 60 : 35));
    if (confidence < 73 || uncertain || text.length > 512 || !/[a-z\d]/i.test(text)) {
      discarded++;
      if (uncertain && confidence >= 80 && words.length<=64 && retry.length<6 && text.length<=180 &&
          /\b(window|door|building|eave|height|width|roof|pitch|sill|offset|overhang)\b/i.test(text)) {
        retry.push({text, x:Math.min(...words.map(w=>w.x)), right:Math.max(...words.map(w=>w.right)),
          top:Math.min(...words.map(w=>w.top)), bottom:Math.max(...words.map(w=>w.bottom))});
      }
    } else {
      const x = Math.min(...words.map(w => w.x)) * sx;
      const right = Math.max(...words.map(w => w.right)) * sx;
      const y = Math.max(...words.map(w => w.bottom)) * sy;
      const height = y - Math.min(...words.map(w => w.top)) * sy;
      const duplicate = page.lines.some(line => Math.abs(line.y-y) < height && Math.abs(line.x-x) < height &&
        line.text.toLowerCase().trim() === text.toLowerCase());
      if (!duplicate) lines.push({text, x, right, y, height, axis:'x', ocr:true, confidence});
    }
    words = [];
  }
  // TSV level 5 contains individual words. Preserve Tesseract's block, paragraph and
  // line boundaries so a measurement cannot be borrowed from an unrelated note.
  for (const raw of tsv.split('\n')) {
    if (!raw.startsWith('5\t')) continue;
    const cols = raw.split('\t');
    const id = cols.slice(1,5).join(':');
    const [x, top, width, height, score] = cols.slice(6,11).map(Number);
    const text = cols[11]?.trim();
    if (!text) continue;
    if (![x,top,width,height,score].every(Number.isFinite) || x < 0 || top < 0 || width <= 0 || height <= 0 ||
        x+width > canvas.width || top+height > canvas.height || score > 100) throw Error('Invalid OCR location');
    if (id !== row || (words.length && x - words.at(-1).right > 3 * height)) flush();
    row = id;
    words.push({text, x, top, right:x+width, bottom:top+height, score});
  }
  flush();
  const confidence = lines.length ? Math.round(lines.reduce((sum, l) => sum + l.confidence, 0) / lines.length) : null;
  return {lines, confidence, discarded, retry};
}

// Re-read uncertain digits at a normalized character height. Accept only a
// high-confidence second reading in agreement with the complete first line.
async function recheck(worker, canvas, page, result, deadline, signal) {
  for(const row of result.retry) {
    if(Date.now()>=deadline)break;
    const h=row.bottom-row.top,w=row.right-row.x;
    const factor=Math.min(3,34/h,2400/w);
    if(h<6||w<10||factor*h<12)continue;
    const crop=document.createElement('canvas');
    try{
      crop.width=Math.ceil(w*factor)+48;crop.height=Math.ceil(h*factor)+48;
      const ctx=crop.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,crop.width,crop.height);
      ctx.drawImage(canvas,row.x,row.top,w,h,24,24,w*factor,h*factor);
      const second=await bounded(worker.recognize(crop,{}, {text:false,tsv:true}),Math.min(4000,deadline-Date.now()),signal);
      const checked=labels(second.data.tsv,{...page,width:crop.width,height:crop.height,lines:[]},crop);
      if(checked.discarded||checked.lines.length!==1||checked.lines[0].text!==row.text)continue;
      const sx=page.width/canvas.width,sy=page.height/canvas.height;
      result.lines.push({...checked.lines[0],x:row.x*sx,right:row.right*sx,y:row.bottom*sy,height:h*sy});
      result.discarded--;
    }finally{crop.width=crop.height=0;}
  }
}

export async function readScanLabels(doc, {signal, onProgress} = {}) {
  signal?.throwIfAborted();
  const pages = doc.pages.map(p => ({...p, lines:p.lines.slice()}));
  const targets = pages.filter(needsLabels);
  if (!targets.length) return pages;
  let left = 150000, chars = 3000000;
  for (const p of pages) for (const line of p.lines) { left--; chars -= line.text.length; }
  const pending = (p, status) => { p.ocr = {status, count:0, confidence:null, discarded:0}; };
  targets.forEach((p, i) => pending(p, i < maxSheets ? 'unavailable' : 'limit'));
  const selected = targets.slice(0, maxSheets);
  const deadline = Date.now() + 90000;
  let worker, creating;
  try {
    if (!/^https?:$/.test(globalThis.location?.protocol)) throw Error('Use the hosted planner for scan reading');
    const parent = /\/(?:dist|share)\/(?:index\.html)?$/.test(location.pathname) ? '../' : './';
    const base = new URL(parent + 'share/ocr/', location.href).href;
    onProgress?.('Loading the local reader for printed labels…');
    const api = await bounded(engine(base), 16000, signal);
    signal?.throwIfAborted();
    creating = api.createWorker('eng', 1, {
      workerPath:base+'worker.min.js', corePath:base+'tesseract-core-lstm.wasm.js',
      langPath:base, gzip:false, cacheMethod:'none', workerBlobURL:false, errorHandler() {}
    });
    worker = await bounded(creating, 20000, signal);
    await bounded(worker.setParameters({tessedit_pageseg_mode:'11'}), 4000, signal);
    for (const page of selected) {
      signal?.throwIfAborted();
      if (Date.now() >= deadline) throw Error(timeout);
      onProgress?.('Reading printed labels on sheet '+page.number+' of '+pages.length+'…');
      const canvas = document.createElement('canvas');
      try {
        const ratio = Math.max(page.width, page.height) / Math.min(page.width, page.height);
        const maxSide = Math.min(3100, Math.floor(Math.sqrt(maxPixels * ratio)));
        await bounded(doc.renderPage(page.number, canvas, {maxSide, markup:false}), Math.min(16000, deadline-Date.now()), signal);
        if (canvas.width * canvas.height > maxPixels + 10000 || !canvas.width || !canvas.height) throw Error('Invalid scan size');
        signal?.throwIfAborted();
        const result = await bounded(worker.recognize(canvas, {}, {text:false, tsv:true}), Math.min(20000, deadline-Date.now()), signal);
        const extracted=labels(result.data.tsv, page, canvas);
        if(extracted.retry.length)await recheck(worker,canvas,page,extracted,deadline,signal);
        const {lines, confidence, discarded} = extracted;
        const length = lines.reduce((n, l) => n+l.text.length, 0);
        if (lines.length > Math.min(1500,left) || length > Math.min(100000,chars)) {
          pending(page, 'limit');
          continue;
        }
        left -= lines.length;
        chars -= length;
        page.lines.push(...lines);
        page.lines.sort((a,b) => a.y-b.y || a.x-b.x);
        page.ocr = {status:lines.length ? 'read' : 'empty', count:lines.length, confidence, discarded};
      } catch (error) {
        signal?.throwIfAborted();
        if (error?.message === timeout) throw error;
        pending(page, 'error');
      } finally { canvas.width = canvas.height = 0; }
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (error?.message === timeout) for (const p of selected) {
      if (p.ocr.status === 'unavailable') pending(p, 'timeout');
    }
    onProgress?.('Printed label reading stopped. Continuing with the original sheets…');
  } finally {
    if (worker) await Promise.resolve(worker.terminate()).catch(() => {});
    else if (creating) creating.then(w => w.terminate()).catch(() => {});
  }
  return pages;
}
