const test=require('node:test');
const assert=require('node:assert/strict');
const {openBusiness,businessMenu}=require('./business-window.cjs');
test('Samo izrecna izbira uporabnika zažene poslovno okno',()=>{
 let entries;businessMenu({Menu:{buildFromTemplate:x=>x}},{setMenu:x=>entries=x});
 assert.equal(entries[0].label,'Poslovna aplikacija');
 assert.equal(entries[0].submenu[1].label,'Gmail');
});
test('Windows zažene okno s stalnim naslovom brez podatkov iz preizkusne različice',async()=>{
 for(const page of ['home','gmail','drive']){
  const calls=[];
  await openBusiness(page,()=>assert.fail(),(exe,url)=>calls.push([exe,url]),{ProgramFiles:'C:\\Program Files'});
  assert.deepEqual(calls,[['C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe','https://davidzagi-dr.github.io/vsena-1/'+(page==='home'?'':'index.html?open='+page)]]);
 }
});
test('Brez Edge odpre samo preverjeno stran v privzetem brskalniku',async()=>{
 const urls=[];const missing=()=>{throw Object.assign(Error(),{code:'ENOENT'})};
 await openBusiness('home',url=>urls.push(url),missing,{ProgramFiles:'C:\\Program Files'});
 await assert.rejects(openBusiness('https://invalid.example/',url=>urls.push(url),missing,{}));
 assert.deepEqual(urls,['https://davidzagi-dr.github.io/vsena-1/']);
});
test('Poslovna bližnjica preskoči nalaganje in čiščenje testnega profila',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
 const main=read('main.cjs');
 const start=main.indexOf("if(process.argv.includes('--business-live'))");
 const end=main.indexOf('const preview=',start);
 assert.ok(start>0&&end>start&&end<main.indexOf('ses.clearStorageData'));
 const route=vm.runInNewContext('(async(defaultPackaged,process,require,app)=>{'+main.slice(start,end)+'})');
 const events=[],run=(normal,args,platform='win32')=>route(normal,{argv:args,platform},()=>({openBusiness:async name=>events.push(name)}),{quit:()=>events.push('exit')});
 await run(true,[]);await assert.rejects(run(false,['--business-live']));await assert.rejects(run(true,['--business-live'],'linux'));
 assert.deepEqual(events,[]);
 await run(true,['--business-live']);
 assert.deepEqual(events,['home','exit']);
 const script=read('build/business.nsh');
 assert.match(script,/CreateShortCut .*"--business-live"/);
 assert.match(script,/customUnInstall\s+Delete/);
 assert.equal(JSON.parse(read('package.json')).build.nsis.include,'build/business.nsh');
});
