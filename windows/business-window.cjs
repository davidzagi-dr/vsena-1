'use strict';
// This launcher never receives an account, token, renderer URL or demo record.
const {win32:path}=require('node:path');
const {spawn}=require('node:child_process');
const targets=new Map([
 ['home','https://davidzagi-dr.github.io/vsena-1/'],
 ['gmail','https://davidzagi-dr.github.io/vsena-1/index.html?open=gmail'],
 ['drive','https://davidzagi-dr.github.io/vsena-1/index.html?open=drive']
]);
function launch(file,url){
 return new Promise((resolve,reject)=>{
  const child=spawn(file,['--app='+url],{shell:false,detached:true,stdio:'ignore',windowsHide:false});
  child.once('error',reject);
  child.once('spawn',()=>{child.unref();resolve();});
 });
}
async function openBusiness(name,external,start=launch,env=process.env){
 const url=targets.get(name);
 if(!url)throw Error('Neznan poslovni pogled.');
 const roots=new Set([env['ProgramFiles(x86)'],env.ProgramFiles]);
 for(const root of roots){
  if(!root||!/^[a-z]:\\/i.test(root))continue;
  try{
   await start(path.join(root,'Microsoft','Edge','Application','msedge.exe'),url);
   return;
  }catch(error){if(error.code!=='ENOENT')throw error;}
 }
 await external(url);
}
function businessMenu({Menu,shell,dialog},win){
 const item=(label,name,accelerator)=>({label,accelerator,click:async()=>{
  try{await openBusiness(name,url=>shell.openExternal(url));}
  catch{dialog.showErrorBox('kamenZAGI','Poslovnega okna ni mogoče odpreti. Preveri namestitev brskalnika.');}
 }});
 win.setMenu(Menu.buildFromTemplate([
  {label:'Poslovna aplikacija',submenu:[
   item('Odpri poslovne podatke','home','Ctrl+Shift+K'),
   item('Gmail','gmail','Ctrl+Shift+G'),
   item('Varnostne kopije Google Drive','drive','Ctrl+Shift+D'),
   {type:'separator'},
   {label:'O poslovnem oknu',click:()=>dialog.showMessageBox(win,{type:'info',message:'Poslovno okno uporablja isto prijavo kot telefon.',detail:'Odpre se v brskalniku Edge ali privzetem brskalniku. Prvič se prijavi s povezavo v internet. Testni podatki iz tega okna se ne prenesejo.'})}
  ]},
  {role:'editMenu'},{role:'viewMenu'},{role:'windowMenu'}
 ]));
}
module.exports={openBusiness,businessMenu};
