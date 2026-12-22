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
