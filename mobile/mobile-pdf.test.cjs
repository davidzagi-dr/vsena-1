const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const {randomUUID}=require('node:crypto');

async function nativeFixture({fail=false}={}){
 const calls=[];
 const logs=[];
 const files={
  async readdir(){return {files:[{name:'0000000000000-'+randomUUID()},{name:'unrelated.pdf'}]};},
  async rmdir(p){logs.push(p);},
  async writeFile(p){calls.push(['write',p]);return {uri:'file:///cache/'+p.path};},
 };
 const share={async share(p){calls.push(['share',p]);if(fail)throw Error('Cancelled');}};
 const node=tag=>({tag,children:[],append(...children){this.children.push(...children);},addEventListener(){},setAttribute(){},showModal(){this.open=true;}});
 const body=node('body');
 const win={Capacitor:{isNativePlatform:()=>true,Plugins:{Filesystem:files,Share:share}}};
 const code=await fs.readFile(path.join(__dirname,'mobile-pdf.js'),'utf8');
 vm.runInNewContext(code,{window:win,document:{body,createElement:node},crypto:{randomUUID},btoa,Uint8Array});
 win.kamenMobilePdf.setRenderer(async()=>new File(['%PDF-1.4 '+'.'.repeat(600)],'../test?.pdf',{type:'application/pdf'}));
 await win.kamenMobilePdf.document('offers','fixture');
 const dialog=body.children.at(-1);
 return {dialog,button:dialog.children.find(n=>n.textContent==='Deli PDF …'),calls,logs};
}

test('native export writes a temporary PDF only after the user chooses the system share sheet',async()=>{
 const f=await nativeFixture();
 assert.equal(f.dialog.open,true);
 assert.equal(f.calls.length,0);
 await f.button.onclick();
 const [write,payload]=f.calls[0];
 assert.equal(write,'write');
 assert.equal(payload.directory,'CACHE');
 assert.match(payload.path,/^kz-preview-pdf\/\d{13}-[a-f0-9-]{36}\/[^/]+\.pdf$/);
 assert.equal(Buffer.from(payload.data,'base64').subarray(0,5).toString(),'%PDF-');
 assert.deepEqual(Array.from(f.calls[1][1].files),['file:///cache/'+payload.path]);
 assert.ok(f.logs.every(x=>x.path.startsWith('kz-preview-pdf/')&&!x.path.includes('unrelated')));
});

test('native export removes its newly prepared cache folder when share fails',async()=>{
 const f=await nativeFixture({fail:true});
 await f.button.onclick();
 const written=f.calls[0][1].path;
 assert.ok(f.logs.some(x=>x.recursive&&written.startsWith(x.path+'/')&&!x.path.includes('0000000000000')));
});
