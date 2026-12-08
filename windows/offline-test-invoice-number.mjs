// The transport commits this snapshot with a revision check in windows-test.
export function issueTestInvoice(workspaceId, data, id, year, now = new Date()) {
  if (workspaceId !== 'windows-test') throw Error('Zahtevano je testno okolje.');
  if (!/^\d{2}$/.test(year) || !Array.isArray(data.invoices)) throw Error('Neveljavni podatki računa.');
  const next = structuredClone(data);
  const invoice = next.invoices.find(item => item.id === id);
  if (!invoice) throw Error('Račun ne obstaja.');
  if (invoice.number) return next;
  if (invoice.status !== 'Osnutek') throw Error('Izdati je mogoče samo osnutek.');

  let maximum = 0;
  const archived = (next.trash || []).filter(entry => entry.type === 'invoices').map(entry => entry.data);
  for (const record of [...next.invoices, ...archived]) {
    const numbers = [record.number, ...(record.correctionHistory || []).map(change => change.original?.number)];
    for (const number of numbers) {
      const match = String(number || '').trim().match(/^(\d+)-(\d{2})$/);
      if (match?.[2] === year) maximum = Math.max(maximum, Number(match[1]));
    }
  }
  if (!Number.isSafeInteger(maximum+1)) throw Error('Neveljavna številka.');
  invoice.number = String(maximum+1).padStart(3,'0') + '-' + year;
  invoice.status = 'Poslano';
  invoice.issuedAt = now.toISOString();
  return next;
}
