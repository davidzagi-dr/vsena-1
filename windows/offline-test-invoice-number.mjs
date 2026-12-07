// Test workspace only. Caller must commit with compare-and-swap.
export function issueTestInvoice(workspaceId,data,id,year){
 if(workspaceId!=='windows-test')throw Error('Zahtevano je testno okolje.');
 if(!/^\d{2}$/.test(year)||!Array.isArray(data.invoices))throw Error('Neveljavni podatki računa.');
 const next=structuredClone(data);
 const invoice=next.invoices.find(x=>x.id===id);
 if(!invoice)throw Error('Račun ne obstaja.');
 if(invoice.number)return next;
 let max=0;
 for(const item of next.invoices){
  const match=String(item.number||'').match(/^([0-9]+)-([0-9]{2})$/);
  if(match&&match[2]===year)max=Math.max(max,Number(match[1]));
 }
 if(!Number.isSafeInteger(max+1))throw Error('Neveljavna številka.');
 invoice.number=String(max+1).padStart(3,'0')+'-'+year;
 return next;
}
