(() => {
 const native=window.Capacitor?.isNativePlatform?.();
 const state=document.documentElement.dataset;
 if(!window.isSecureContext||!crypto.subtle||!window.indexedDB||!navigator.locks){
  state.mobileOffline='unsupported';
  const notice=document.createElement('p');notice.setAttribute('role','alert');notice.className='mobile-compat';
  notice.textContent='Na tej napravi varno shranjevanje ni na voljo. Uporabi najnovejši Safari ali Chrome. Ne vnašaj poslovnih podatkov.';
  document.body.prepend(notice);
  return;
 }
 if(native){state.mobileOffline='bundled';return;}
 if(!navigator.serviceWorker){state.mobileOffline='no-worker';return;}
 navigator.serviceWorker.register('./mobile-sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready)
  .then(()=>{state.mobileOffline='ready';},()=>{state.mobileOffline='failed';});
})();
