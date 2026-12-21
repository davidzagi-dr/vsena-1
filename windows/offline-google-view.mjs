import {driveStatus,checkRestore} from './offline-drive-check.mjs';
import {createGoogleService} from './offline-google-service.mjs';

let libraries;
function loadPdfLibraries() {
  if (!libraries) libraries = Promise.all(['html2canvas','jspdf'].map(name => new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = './vendor/' + name + '.js';
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(Error('Lokalna knjižnica PDF ni dosegljiva.')); };
    document.head.append(script);
  }))).catch(error => { libraries = undefined; throw error; });
  return libraries;
}

export function mountDesktopGoogle(identity, desktop) {
  const request = identity ? createGoogleService({...identity, request:(service,body,token) =>
    service==='drive-backup'&&desktop?.drive ? desktop.drive(body,token) :
    body.action === 'connect' ? desktop.connectGmail(token) : desktop.request(service,body,token)
  }) : async () => { throw Error('Za Google storitve se prijavi prek spleta.'); };
  const mailbox=window.zagMountMailbox(body => request('gmail-api',body), loadPdfLibraries);
  window.kamenMobilePdf?.setRenderer(mailbox.documentPdf,mailbox.htmlPdf);
  window.zagGmailTest = () => window.zagSettingsMailStatus();
  window.zagGmailConnect = async button => {
    button.disabled = true;
    const message = document.getElementById('zag-settings-mail-result') || document.getElementById('zag-gmail-test-result');
    try {
      await request('gmail-api',{action:'connect'});
      message.textContent = 'Potrdi dostop v brskalniku, nato izberi Preveri povezavo.';
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  };
  if (!identity || (desktop?.readOnly&&!desktop.drive)) return;
  // The backup service controls access. A status request never uploads test workspace data.
  const mountDrive = () => {
    const panel = document.getElementById('zag-backup-panel');
    if (!panel || panel.dataset.desktop) return;
    panel.dataset.desktop = '1';
    const button = panel.querySelector('[data-drive-backup]');
    const connect = panel.querySelector('button');
    connect.remove();
    const status = panel.querySelector('#zag-drive-result');
    button.textContent = 'Preveri zadnjo kopijo';
    button.disabled = false;
    button.onclick = async () => {
      trial.disabled = button.disabled = true;
      status.textContent = 'Preverjam povezavo z Google Drive …';
      try {
        const data = await request('drive-backup',{action:'status'});
        status.textContent=driveStatus(data);
      } catch (error) { status.textContent = error.message; }
      finally { trial.disabled = button.disabled = false; }
    };
    const trial=document.createElement('button');
    trial.type='button';trial.className='btn secondary';trial.textContent='Poskusna obnovitev';
    const progress=document.createElement('p');progress.setAttribute('role','status');
    progress.textContent='Preizkus samo prebere zadnjo kopijo in preveri datoteke. Podatki se ne prepišejo.';
    button.after(trial,progress);
    trial.onclick=async()=>{
      if(trial.disabled)return;
      trial.disabled=button.disabled=true;
      try{
        const report=await checkRestore(request,(start,total)=>{
          progress.textContent='Preverjam obnovitev … '+start+(total?' od '+total:'');
        },()=>trial.isConnected);
        if(!report)return;
        const {counts:c,total,stamp}=report;
        const date=new Intl.DateTimeFormat('sl-SI',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Ljubljana'}).format(new Date(stamp));
        progress.textContent='Poskusna obnovitev uspela za kopijo z dne '+date+'. Preverjene datoteke: '+total+
          '. Stranke: '+c.clients+', projekti: '+c.projects+', ponudbe: '+c.offers+', računi: '+c.invoices+', koš: '+c.trash+'. Podatki ostajajo nespremenjeni.';
      }catch(error){progress.textContent='Obnovitev ni potrjena. '+error.message;}
      finally{trial.disabled=button.disabled=false;}
    };
    status.textContent = 'Preveri stanje varnostne kopije poslovnih podatkov.';
    const help=panel.querySelector('.help');
    if(help)help.textContent='Predvideni termin je ob 2.00 po slovenskem času. Samodejni zagon je v testnem okolju izključen.';
    panel.hidden = false;
  };
  new MutationObserver(mountDrive).observe(document.getElementById('app'),{childList:true});
  mountDrive();
}
