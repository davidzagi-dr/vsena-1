# Izdani računi: preizkus in varna namestitev migracije

**Migracija 20261208051816 še ni pripravljena za produkcijo.** Prvotni osnutek je rezerviral le številke iz trenutnega seznama računov, koša in zgodovine popravkov v JSON. Popravek na razvojni veji preizkusa uvaja trajno, strežniško evidenco številk, zato brisanje koša ali izguba dela zgodovine ne sprosti že dodeljenih številk. Evidenca ohrani morebitne obstoječe kolizije brez renumeriranja; novih lastnikov že rezervirane številke ne dovoli. Ne uporabljaj produkcijskega projekta za preizkus.

## Kako izvesti regresijo

1. V **ločeni lokalni instanci PostgreSQL** ustvari svežo prazno bazo z imenom `zagorc_invoice_regression`. V njej ne sme biti poslovnih podatkov ali produkcijskih povezav.
2. V korenu repozitorija izvedi:
   ```sh
   # Namesti samo lokalno razvojno orodje; gesla ne vpisuj v ukaz.
   node supabase/tests/invoice-numbering-regressions.mjs postgresql://postgres@127.0.0.1:5432/zagorc_invoice_regression
   ```
   Odjemalec `psql` mora biti v PATH; če je zahtevano geslo, uporabi namenski lokalni `PGPASSWORD`. Odjemalec zahteva naslov loopback, baza pa preveri namensko ime in da je prazna; enkratni test pusti sintetične podatke v namenski bazi. Pred ponovitvijo zaženi svežo testno instanco.
3. Test uporabi dejansko migracijo in dve ločeni seji. Preveri neodobrenega uporabnika, osnutek, rezervacije v košu in zgodovini, obnovitev, stare letnike, štiri mesta, podvojene številke z vodilnimi ničlami, konflikt revizij in varno ponovitev. Zadnji test mora preprečiti ponovno uporabo številke trajno odstranjenega računa; z izvirnikom je pričakovan neuspeh, s popravkom pa mora biti uspešen. Dodaten test preveri ročno ponovno uporabo in preskočen zapis.
4. To ni poln Supabase preizkus. V izoliranem Supabase okolju ponovi z dvema prijavljenima odobrenima računoma in enim neodobrenim, z dejanskimi politikami RLS, RPC pravicami in odjemalci. Preveri prehod okoli lokalne polnoči v Ljubljani ločeno: ta fixture preveri izolacijo letnikov, ne simulira ure na meji leta. Dodaj ločeno matriko za ponudbe, DDV 22 % in 9,5 %, obrnjeno obveznost, popuste, plačila, prenose projekt → ponudba → račun, PDF in QR UPN; ta test teh izračunov ne potrjuje.

## Pogoj za prihodnjo produkcijsko objavo

- Razvojni popravek uporablja ločeno tabelo z normalizirano številko in lastnikom na delovni prostor. RLS je vključen brez neposrednih pravic aplikacijskih vlog. Izbira naslednje številke in rezervacija sta v isti transakciji. Zgodovinski podatki se idempotentno preberejo iz aktivnih računov, koša in zgodovine; stare primere, ki jih JSON več ne vsebuje, pred objavo preveri proti zanesljivemu arhivu. Ne renumeriraj starih računov in ne izbriši podvojenih zapisov samodejno.
- Predlagano nadgradnjo najprej preizkusi na sintetičnih scenarijih, nato na varni in ustrezno odobreni kopiji podatkov s posnetkom pred/po. Naredi kontrolni pregled podvojenih številk ter števcov po letnikih brez izpisovanja poslovnih zapisov v poročilo. Preveri obstoječi spletni in Windows odjemalec, dovoljenja in sočasni izdaji iz dveh naprav.
- Šele po izrecni potrditvi uporabnika za produkcijo: shrani trenutno definicijo funkcij, pravice ter preverljivo varnostno kopijo; med kratkim usklajenim oknom brez izdaje računov izvedi pregled in transakcijsko nadgradnjo. Po namestitvi ponovno preveri pravice, števce, napake in delovanje odjemalcev brez ustvarjanja lažnih produkcijskih računov.
- Če pride do napake **pred** prvo izdajo, uporabi predhodno preizkušen povratni skript za RPC/trigger in preveri pravice. Če je po namestitvi račun že izdan, ga ne vračaj na star posnetek in ne odstranjuj novih rezervacij; začasno zaustavi izdajanje, ohrani poslovne podatke in popravi naprej. Ker starejši RPC ni upošteval trajnih rezervacij, slepa vrnitev na stari RPC po izdaji ni varna.
