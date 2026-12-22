import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPORT_APP,REPORT_TAGLINE} from './dist/report.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const building=readFileSync(new URL('assets/building.png',import.meta.url));
assert.equal(building.subarray(1,4).toString(),'PNG');
assert.equal(REPORT_APP,'Taylor Panel Lab');
assert.equal(REPORT_TAGLINE,'Plan your entire metal exterior in one place');
for(const path of ['','share/','woodcrafters-24076/']){
  const html=read(path+'index.html');
  assert.ok(html.includes('href="/Taylor-Panel-Lab/'+path+'"'));
  assert.ok(html.includes('content="no-referrer"'));
  assert.ok(html.includes('target.search = location.search;'));
  assert.ok(html.includes('target.hash = location.hash;'));
  assert.ok(html.includes('location.replace(target.href);'));
  assert.ok(!/[0-9a-f]{64}/i.test(html));
}
assert.ok(read('dist/index.html').includes('<strong>'+REPORT_APP+'</strong><small>'+REPORT_TAGLINE+'</small>'));
assert.ok(read('build-standalone.mjs').includes("new URL('index.html',preview)"));
assert.ok(read('build-standalone.mjs').includes("new URL('share/index.html',preview)"));
console.log('Previous addresses and archived planner branding passed.');
