export const defaults = {
  project: { enabled: true, days: 3, time: "08:00" },
  deadline: { enabled: true, days: 0, time: "08:00" },
  task: { enabled: true, days: 0, time: "08:00" },
  important: { enabled: true, days: 1, time: "08:00" },
  invoice: { enabled: true, days: 0, time: "08:00" },
  backup: { enabled: true, days: 0, time: "08:00" }
};
export const labels = {
  project:"Prihajajoči projekt", deadline:"Rok izdelave", task:"Koledarsko opravilo",
  important:"Pomembno opravilo", invoice:"Zapadel neplačan račun", backup:"Neuspešna varnostna kopija"
};
export function validRules(value) {
  return value && Object.keys(defaults).every(k => {
    const r=value[k];
    return r && typeof r.enabled==="boolean" && Number.isInteger(r.days) && r.days>=0 && r.days<=60 &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time);
  });
}
export function localClock(now) {
  const values=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
    timeZone:"Europe/Ljubljana", year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).formatToParts(now).map(p=>[p.type,p.value]));
  return {date:values.year+"-"+values.month+"-"+values.day,time:values.hour+":"+values.minute};
}
export function due(event,rules,clock) {
  const r=rules[event.kind];
  if (!r?.enabled || clock.time<r.time || !event.id || !event.event_date) return null;
  if (event.kind==="backup") return "backup/"+event.event_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.event_date)) return null;
  const delta=(Date.parse(event.event_date)-Date.parse(clock.date))/86400000;
  if (event.kind==="invoice") {
    if (!(delta <= -(1+r.days))) return null;
  } else if (!(delta>=0 && delta<=r.days)) return null;
  return [event.kind,event.id,event.event_date].join("/");
}