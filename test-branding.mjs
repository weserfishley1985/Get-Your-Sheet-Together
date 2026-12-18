import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPORT_APP,REPORT_TAGLINE} from './dist/report.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
assert.equal(REPORT_APP,'Get Your Sheet Together');
assert.equal(REPORT_TAGLINE,'Plan your entire metal exterior in one place');
for(const [file,count] of [['dist/index.html',1],['index.html',1],['share/index.html',3]]){
  const html=read(file);
  const masthead='<strong>'+REPORT_APP+'</strong><small>'+REPORT_TAGLINE+'</small>';
  assert.equal(html.split(masthead).length-1,count,file);
  assert.ok(html.includes('<meta name="description" content="'+REPORT_TAGLINE+'">'));
  const shared=file.startsWith('share/');
  const title=(shared?'Shared project | ':'')+REPORT_APP;
  assert.ok(html.includes('<title>'+title+'</title>'),file);
  assert.equal(html.includes('id="savePreview"'),file==='index.html');
  assert.equal(html.includes('id="shareBar"'),shared);
  assert.equal(html.includes('<!--brand-->'),false);
  // Supplier URLs and catalog part numbers stay intact.
  assert.equal(/\btaylor[\s_-]+metal\b/i.test(html),false,file);
}
assert.ok(read('index.html').includes("a.download='Get-Your-Sheet-Together.html'"));
assert.ok(read('shared-source/share-ui.js').includes(" | "+REPORT_APP));
console.log('Planner, download, shared viewer and report branding passed.');
