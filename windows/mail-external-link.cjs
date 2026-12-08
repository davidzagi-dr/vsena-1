const {isIP}=require('node:net');
function mailboxExternalUrl(raw){
 if(typeof raw!=='string'||raw.length>4096||/[\u0000-\u0020\u007f\\]/.test(raw))throw Error('Neveljavna povezava iz pošte.');
 const url=new URL(raw);
 const host=url.hostname;
 if(url.protocol!=='https:'||url.port||url.username||url.password||
    host.startsWith('[')||isIP(host)||!host.includes('.')||host.endsWith('.')||
    /\.(localhost|local|internal|lan|home|corp)$/.test(host))throw Error('Povezava iz pošte ni javni naslov HTTPS.');
 return url.href;
}
module.exports={mailboxExternalUrl};
