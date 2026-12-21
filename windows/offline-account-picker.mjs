const prefix='windows-test-user:';
const normalize=email=>String(email||'').trim().toLowerCase();

export function profileEmail(identity,expected,storage){
 const email=normalize(identity.verifiedEmail);
 if(!email||!identity.userId)throw Error('Manjka potrjena e-pošta uporabnika.');
 if(normalize(expected)&&normalize(expected)!==email)
  throw Error('Izbran je drug Google račun. Izberi pravi račun ali počisti e-pošto.');
 const existing=storage.getItem(prefix+email);
 if(existing&&existing!==identity.userId)
  throw Error('Ta naslov je povezan z drugim lokalnim profilom. Prijava je ustavljena.');
 return email;
}

export function mountAccountPicker(gate,storage){
 const email=gate.querySelector('[name=email]');
 const accounts=[];
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!key?.startsWith(prefix)||!storage.getItem(key))continue;
  const address=key.slice(prefix.length);
  if(address.length<=254&&/^[^@\s]+@[^@\s]+$/.test(address))accounts.push(address);
 }
 if(!accounts.length)return;
 const picker=document.createElement('select');
 picker.setAttribute('aria-label','Profil na napravi');
 picker.add(new Option('Drug račun ali ročni vnos',''));
 for(const address of accounts.sort()){
  const [name,domain]=address.split('@');
  picker.add(new Option(name.slice(0,2)+'…'+(name.length>3?name.slice(-1):'')+'@'+domain,address));
 }
 picker.onchange=()=>{
  email.value=picker.value;
  for(const field of gate.querySelectorAll('input[type=password]'))field.value='';
  gate.querySelector('[name=remember]').checked=false;
  gate.querySelector('[role=status]').textContent='';
  (picker.value?gate.querySelector('[name=vault]'):email).focus();
 };
 email.addEventListener('input',()=>{picker.value='';});
 email.before(picker);
}
