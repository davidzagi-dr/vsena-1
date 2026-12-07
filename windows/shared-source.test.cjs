const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
test('Windows uses the shared web application and its scripts',()=>{
 const root=path.resolve(__dirname,'..');
 const generator=fs.readFileSync(path.join(__dirname,'prepare-business-preview.cjs'),'utf8');
 assert.ok(generator.includes("fs.readFileSync(path.join(root,'index.html'),'utf8')"));
 for(const file of ['index.html','iskanje.js','obvestila.js']){
  assert.ok(fs.statSync(path.join(root,file)).size>0,file);
  if(file!=='index.html')assert.ok(generator.includes("'"+file+"'"),file);
 }
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 for(const route of ['home','gmail','invoices','offers','projects','completed-projects','calendar','shopping','clients','expenses','reports','activity','trash','settings'])assert.ok(html.includes("['"+route+"',"),route);
});
