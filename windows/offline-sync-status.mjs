const labels={initialized:'Sinhronizirano',synced:'Sinhronizirano',pending:'Čakanje na sinhronizacijo',syncing:'Sinhroniziranje…',offline:'Brez internetne povezave',retry:'Napaka pri sinhronizaciji – ponovni poskus',conflict:'Spremembe zahtevajo pregled'};
export function bindSyncStatus(element){
 element.setAttribute('role','status');
 element.setAttribute('aria-live','polite');
 return state=>{
  element.textContent=Object.hasOwn(labels,state)?labels[state]:'Stanje sinhronizacije ni znano';
  element.dataset.syncState=Object.hasOwn(labels,state)?state:'unknown';
 };
}
