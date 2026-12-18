// Rebuild the single-file customer app from the editable source using Node 22.
import {sharedPage} from './shared-source/render.mjs';
import {readFile, readdir, writeFile, mkdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

const root=new URL('./',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const escapeScript=text=>text.replace(/<\/script/gi,'<\\/script');
const script=text=>'<script>\n'+escapeScript(text)+'\n</script>';

function moduleFactory(file,text) {
  const name=file.slice(0,-4);
  const exports=Array.from(text.matchAll(/\bexport (?:async )?(?:function|class|const|let)\s+([\w$]+)/g),match=>match[1]);
  if(name==='geometry')exports.push('FT');
  const body=text
    .replace(/import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)\.mjs['"];?/g,
      (_,bindings,dependency)=>'const {'+bindings+'}=use('+JSON.stringify(dependency)+');')
    .replace("import * as THREE from './vendor/three.module.js';",'const THREE=threeLibrary;')
    .replace(/import\('\.\/roof3d\.mjs'\)/g,'getWebGLViewer()')
    .replace(/import\('\.\/roof3d-fallback\.mjs'\)/g,"Promise.resolve(use('roof3d-fallback'))")
    .replace(/\bexport (?=(async\s+)?(?:function|class|const|let)\b)/g,'');
  return 'factories['+JSON.stringify(name)+']=function(){\n'+body+'\nreturn {'+exports+'};\n};';
}

const files=(await readdir(new URL('dist/',root))).filter(path=>path.endsWith('.mjs')).sort();
const factories=await Promise.all(files.map(async name=>moduleFactory(name,await read('dist/'+name))));
const loader="'use strict';\nconst factories=Object.create(null), cache=Object.create(null);\nfunction use(id){if(!cache[id])cache[id]=factories[id]();return cache[id];}\nlet threeLibrary=null;\nasync function getWebGLViewer(){\n if(!threeLibrary){\n  const source=Uint8Array.from(atob(document.getElementById('three-source').textContent.trim()),c=>c.charCodeAt(0));\n  const js=await new Response(new Blob([source]).stream().pipeThrough(new DecompressionStream('gzip'))).text();\n  const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));\n  try{threeLibrary=await import(url);}finally{URL.revokeObjectURL(url);}\n }\n return use('roof3d');\n}\n";
const download="const originalPreview='<!doctype html>\\n'+document.documentElement.outerHTML;\ndocument.getElementById('savePreview').onclick=()=>{\n const url=URL.createObjectURL(new Blob([originalPreview],{type:'text/html'}));\n const a=document.createElement('a');a.href=url;a.download='Get-Your-Sheet-Together.html';a.click();\n setTimeout(()=>URL.revokeObjectURL(url),10000);\n};\n";
const onError="\n}catch(error){document.getElementById('preview-error').textContent='Could not start the planner. Download the planner and open it in a current browser. '+error.message;}\n";
// Report helpers share the same module registry as the interactive viewer.
const reports=(await Promise.all(['pdf-views.js','pdf-walls.js','pdf-core.js','pdf-download.js'].map(f=>read('reports/'+f)))).join('\n');
const app=download+'try{\n'+loader+factories.join('\n')+'\n'+reports+"\nuse('app');"+onError;
new Function(app);
const three=gzipSync(await read('dist/vendor/three.module.js'),{level:9}).toString('base64');
const scripts=script(await read('dist/vendor/leaflet.js'))+
  '\n<script type="application/octet-stream" id="three-source">'+three+'</script>\n'+script(app);
const css=await read('reports/pdf-ui.css')+'\n'+await read('dist/vendor/leaflet.css')+'\n'+await read('dist/app.css');
const template=await read('dist/index.html');
const poster=await read('assets/workshop-first-frame.svg');
const output=template.replace("<link rel=\"stylesheet\" href=\"vendor/leaflet.css\"><link rel=\"stylesheet\" href=\"app.css\">",()=>'<style>'+css+'</style>')
  .replace('</header>',()=>'<div class="preview-files"><button id="savePreview" type="button" aria-label="Download planner" title="Download planner"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg><span>Download planner</span></button><span id="preview-error" role="alert"></span></div></header>')
  .replace('<div id="three" aria-label="Interactive 3D roof and wall model"></div>',match=>match+poster)
  .replace("<script src=\"vendor/leaflet.js\"></script><script type=\"module\" src=\"app.mjs\"></script>",()=>scripts);
if(!output.includes('id="three-source"')||!output.includes('id="savePreview"'))throw Error('Planner template is missing its entry points.');
const shared=sharedPage(output,poster);
await mkdir(new URL('share/',root),{recursive:true});
// Keep the planner download self-contained. The shared page uses one
// cacheable asset for the gate, overview and full planner.
const building=await readFile(new URL('assets/building.png',root));
const standalone=output.replace('src="../assets/building.png"','src="data:image/png;base64,'+building.toString('base64')+'"');
await writeFile(new URL('index.html',root),standalone);
await writeFile(new URL('share/index.html',root),shared);
