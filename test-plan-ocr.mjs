import assert from 'node:assert/strict';
import {readScanLabels} from './dist/plan-ocr.mjs';

// Stand-in for the browser worker. Real recognition uses the hosted WASM and English data.
const base = 'https://example.invalid/planner/share/ocr/';
const page = n => ({number:n, width:500, height:350, lines:[], annotations:[]});
const row = (line, word, x, text, score) =>
  [5,1,1,1,line,word,x,50*line,75,24,score,text].join('\t');
const tsv = [
  row(1,1,40,'Building',96), row(1,2,123,'width:',92), row(1,3,211,"48'-0\"",90),
  row(2,1,40,'Depth',98), row(2,2,123,'24',33), row(2,3,211,'ft',98),
  row(3,1,40,'Eave',94), row(3,2,123,'3800',95), row(3,3,211,'mm',97)
].join('\n');
let started = 0, stopped = 0, scripts = 0;
const controller = new AbortController();
globalThis.location = new URL('../index.html', base);
globalThis.document = {
  createElement() { return {}; },
  head:{appendChild(script) {
    scripts++;
    assert.equal(script.src, base+'tesseract.min.js');
    script.onload();
  }}
};
globalThis.Tesseract = {
  async createWorker(language, model, options) {
    started++;
    assert.equal(language, 'eng');
    assert.equal(model, 1);
    assert.equal(options.workerPath, base+'worker.min.js');
    assert.equal(options.corePath, base+'tesseract-core-lstm.wasm.js');
    assert.equal(options.langPath, base);
    assert.equal(options.gzip, false);
    assert.equal(options.workerBlobURL, false);
    return {
      async setParameters(opts) { assert.equal(opts.tessedit_pageseg_mode, '11'); },
      async recognize(canvas, _, output) {
        assert.equal(output.tsv, true);
        if (canvas.n === 20) {
          queueMicrotask(() => controller.abort());
          return new Promise(() => {});
        }
        if (canvas.n === 5) throw Error('failed page');
        return {data:{tsv:canvas.n === 4 ? '' : tsv}};
      },
      async terminate() { stopped++; }
    };
  }
};
const native = Array.from({length:10}, (_,i) => ({text:'Building dimension '+i, y:300, x:10}));
const rendered = [];
async function renderPage(n, canvas, opts) {
  assert.equal(opts.markup, false);
  assert.ok(opts.maxSide <= 3100);
  rendered.push(n);
  Object.assign(canvas, {n, width:1000, height:700});
}
const doc = {pages:[page(1), {...page(2), lines:native}, {...page(3), dxf:{}},
  {...page(4), raster:true}, page(5), {...page(6), lines:native.slice(0,1)}], renderPage};
const progress = [];
const pages = await readScanLabels(doc, {onProgress:m => progress.push(m)});
assert.deepEqual(rendered, [1,4,5,6]);
assert.deepEqual(pages.map(p => p.ocr?.status), ['read',undefined,undefined,'empty','error','read']);
assert.equal(pages[0].ocr.discarded, 1);
assert.equal(pages[0].ocr.count, 2);
assert.equal(pages[0].ocr.confidence, 94);
assert.deepEqual(pages[0].lines[0], {text:"Building width: 48'-0\"", x:20, y:37, height:12,
  right:143, axis:'x', ocr:true, confidence:93});
assert.equal(pages[0].lines[1].text, 'Eave 3800 mm');
assert.equal(doc.pages[0].lines.length, 0);
assert.equal(doc.pages[5].lines.length, 1);
assert.equal(pages[5].lines.length, 3);
assert.equal(progress.length, 5);
assert.equal(stopped, 1);
globalThis.location = new URL('../../', base);
const many = await readScanLabels({pages:Array.from({length:18}, (_,i) => page(i+1)), renderPage});
assert.equal(many[16].ocr.status, 'limit');
assert.equal(many[17].ocr.status, 'limit');
globalThis.location = new URL('../../dist/', base);
await assert.rejects(readScanLabels({pages:[page(20)],renderPage}, {signal:controller.signal}), {name:'AbortError'});
assert.equal(started, 3);
assert.equal(stopped, 3);
assert.equal(scripts, 1);
globalThis.location = new URL('file:///local/index.html');
const [offline] = await readScanLabels({pages:[page(1)],renderPage});
assert.equal(offline.ocr.status, 'unavailable');
assert.equal(started, 3);
console.log('PASS scan label confidence, coordinates, same-origin assets, limits, recovery and cancellation');
