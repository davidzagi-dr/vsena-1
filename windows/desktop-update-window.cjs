const prepare="typeof window.zagPrepareDesktopUpdate === 'function' && window.zagPrepareDesktopUpdate()";
const ready="typeof window.zagReadyDesktopUpdate === 'function' && window.zagReadyDesktopUpdate()";
const release="typeof window.zagReleaseDesktopUpdate === 'function' && window.zagReleaseDesktopUpdate()";

function desktopUpdateQuiesce(win){
 const wc=win.webContents;
 return async()=>{
  if(win.isDestroyed()||wc.isDestroyed())throw Error('Okno ni pripravljeno.');
  const frame=wc.mainFrame;
  const stillCurrent=()=>!win.isDestroyed()&&!wc.isDestroyed()&&wc.mainFrame===frame&&frame?.url==='kamenzagi-dev://local/connected-test.html';
  let invalid=false;
  const invalidate=()=>{invalid=true;};
  const dispose=()=>wc.removeListener('did-start-navigation',invalidate);
  const current=()=>!invalid&&stillCurrent();
  if(!current())throw Error('Okno ni pripravljeno.');
  wc.once('did-start-navigation',invalidate);
  try{
   if(await frame.executeJavaScript(prepare)!==true)throw Error('Zaključi odprto urejanje pred posodobitvijo.');
   if(!current())throw Error('Okno se je med pripravo spremenilo.');
   return {
    current,
    async flush(){return current()&&await frame.executeJavaScript(ready)===true&&current();},
    async release(){try{if(current())await frame.executeJavaScript(release);}finally{dispose();invalid=true;}},
   };
  }catch(error){dispose();throw error;}
 };
}
module.exports={desktopUpdateQuiesce};
