const test=require('node:test');
const {EventEmitter}=require('node:events');
const assert=require('node:assert/strict');
const {desktopUpdateQuiesce}=require('./desktop-update-window.cjs');
function fixture(){
 const frame={url:'kamenzagi-dev://local/connected-test.html'};
 const stage=[];
 let allow=true;
 frame.executeJavaScript=async cmd=>{
  if(cmd.includes('zagPrepareDesktopUpdate')){stage.push('prepare');return allow;}
  if(cmd.includes('zagReadyDesktopUpdate')){stage.push('ready');return allow;}
  if(cmd.includes('zagReleaseDesktopUpdate')){stage.push('release');return true;}
  throw Error('unrecognized');
 };
 const win={isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,mainFrame:frame})};
 return {win,frame,stage,allow:value=>{allow=value;}};
}
test('main process requires a prepared and still-current unlocked local frame',async()=>{
 const f=fixture();
 const call=desktopUpdateQuiesce(f.win);
 f.allow(false);
 await assert.rejects(call(),/Zaključi/);
 f.allow(true);
 const held=await call();
 assert.equal(await held.flush(),true);
 await held.release();
 assert.deepEqual(f.stage,['prepare','prepare','ready','release']);
});
test('a replaced renderer cannot release the old hold or confirm profile health',async()=>{
 const f=fixture(),held=await desktopUpdateQuiesce(f.win)();
 f.win.webContents.mainFrame={...f.frame};
 assert.equal(await held.flush(),false);
 await held.release();
 assert.deepEqual(f.stage,['prepare']);
 assert.equal(f.win.webContents.listenerCount('did-start-navigation'),0);
 await assert.rejects(desktopUpdateQuiesce({...f.win,isDestroyed:()=>true})());
});
test('same-frame navigation invalidates the previously prepared window',async()=>{
 const f=fixture(),held=await desktopUpdateQuiesce(f.win)();
 f.win.webContents.emit('did-start-navigation');
 assert.equal(await held.flush(),false);
 await held.release();
 assert.deepEqual(f.stage,['prepare']);
});
