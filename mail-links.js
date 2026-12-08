/* Formatted mail is still rendered with scripts disabled in every variant. */
window.kamenMailLinks=(frame,documentForMail,openExternal)=>{
 const desktop=typeof openExternal==='function';
 const destinations=[];
 if(desktop)frame.setAttribute('sandbox','allow-same-origin');
 for(const anchor of documentForMail.querySelectorAll('a')){
  anchor.removeAttribute('data-kamen-mail-link');
  try{
   const url=new URL(anchor.getAttribute('href')||'');
   if(!(desktop?['https:']:['https:','http:']).includes(url.protocol)||url.username||url.password)throw Error();
   anchor.removeAttribute('download');
   anchor.setAttribute('rel','noopener noreferrer');
   anchor.setAttribute('referrerpolicy','no-referrer');
   if(desktop){
    anchor.removeAttribute('target');
    anchor.setAttribute('href','#');
    anchor.dataset.kamenMailLink=String(destinations.push(url.href)-1);
   }else{
    anchor.setAttribute('href',url.href);
    anchor.setAttribute('target','_blank');
   }
  }catch{anchor.removeAttribute('href');}
 }
 if(desktop)frame.addEventListener('load',()=>{
  const inner=frame.contentDocument;
  if(!inner)return;
  inner.addEventListener('click',event=>{
   const anchor=event.target?.closest?.('a[data-kamen-mail-link]');
   if(!anchor)return;
   event.preventDefault();
   const target=destinations[Number(anchor.dataset.kamenMailLink)];
   if(!frame.isConnected||!event.isTrusted||event.button!==0||!target)return;
   openExternal(target).catch(()=>toast('Povezave ni mogoče odpreti v brskalniku.'));
  },true);
  frame.dataset.kamenLinks='ready';
 });
};
