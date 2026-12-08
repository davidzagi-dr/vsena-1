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
  if (!identity) return;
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
      button.disabled = true;
      status.textContent = 'Preverjam povezavo z Google Drive …';
      try {
        const data = await request('drive-backup',{action:'status'});
        const last = data.lastSuccessAt ? new Intl.DateTimeFormat('sl-SI',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Ljubljana'}).format(new Date(data.lastSuccessAt)) : 'še ni ustvarjena';
        status.textContent = 'Zadnja uspešna kopija: ' + last + '. ' + (data.backupError || (data.running ? 'Kopiranje poteka.' : data.connected ? '' : 'Drive ni povezan.'));
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    };
    status.textContent = 'Preveri stanje varnostne kopije poslovnih podatkov.';
    panel.hidden = false;
  };
  new MutationObserver(mountDrive).observe(document.getElementById('app'),{childList:true});
  mountDrive();
}
