# kamenZAGI – evidenca razvoja

## 2026-12-04 – pregled razvojne veje

- Pregledani sta bili veji `main` in `windows-development` repozitorija `davidzagi-dr/vsena-1`.
- `windows-development` temelji na najnovejšem produkcijskem commitu `cc479eb` (globalni iskalnik) in ga vsebuje; pred tem dnevnikom je bila razvojna veja 16 commitov pred produkcijsko.
- Pregledani so bili prototipi v mapi `windows/` in razvojne spremembe v `index.html`.
- Dodan je ukaz `npm test`, da se pripravljeni testni sklopi lahko ponovijo enotno.
- Izvedba: `npm test` – uspešno, 3 datoteke, 15 trditev skupaj.
- Dodan je GitHub Actions preizkus za spremembe v razvojni veji; prvi zagon (#1) je uspešno prestal vse teste.
- Poskus `npm run build` – neuspešen, ker v okolju ni nameščen `electron-builder`; namestitvenega programa še ni mogoče izdelati.

### Trenutne omejitve in tveganja

- Šifrirana IndexedDB shramba in seja sta prototip. Nista še vključeni v celoten potek urejanja poslovnih podatkov.
- Obstoječa aplikacija še vedno zapisuje glavno poslovno vsebino, metapodatke in konfliktne kopije v `localStorage` v nešifrirani obliki. Opt-in šifrirani odsev tega ne nadomesti.
- Fotografije v obstoječi IndexedDB shrambi niso šifrirane in še niso vključene v trajno offline vrsto.
- `windows/main.cjs` trenutno nalaga produkcijski spletni naslov, zato Electron brez omrežja ne zažene aplikacije. Namestitveni program še ni pripravljen.
- Testi preverijo kodiranje šifriranega posnetka, osnovno serijsko shranjevanje in izolirano funkcijo združevanja. Ne preverijo dejanskega dela aplikacije, IndexedDB v brskalniku, obnove po izklopu naprave ali sinhronizacije z Supabase.
- Supabase projekt je aktiven. Varnostni pregled poroča o javno izvršljivi funkciji `rls_auto_enable()`, opozorilih pri več `SECURITY DEFINER` funkcijah, izklopljeni zaščiti pred razkritimi gesli in optimizaciji ene RLS politike. Teh nastavitev nisem spreminjal, ker zahtevajo namenski pregled pooblastil in vpliva na prijavo.
- Noben poslovni zapis ali varnostna kopija ni bil odprt, spremenjen ali izbrisan. Produkcijska veja in aplikacija nista bili spremenjeni.

### Naslednje naloge

1. Zamenjati `localStorage` kot glavni vir poslovnih podatkov s šifrirano in uporabniško ločeno lokalno shrambo, z varnim uvozom trenutnih podatkov.
2. Vključiti trajno vrsto sprememb in priponk ter sinhronizacijo, vezano na obstoječi CAS/revision protokol.
3. Pripraviti lokalno kopijo spletne aplikacije in jo povezati z Electron ovojnico; šele nato izdelati Windows paket.
4. Preveriti Gmail/OAuth in Drive varnostne kopije z dejanskimi postopki brez poseganja v poslovne zapise.
5. Nadaljevati z Android in iOS ovojnicama ter testiranjem na napravah.

## 2026-12-04 – zanesljivost šifriranega lokalnega shranjevanja

- V `windows/offline-store.mjs` odpravljena napaka, zaradi katere je `flush()` po neuspešnem `setItem()` lahko poročal uspeh: napaka ostane vidna tudi ob poznejšem `flush()` in `load()`.
- Zaporedni zapisi se še naprej izvajajo po vrstnem redu; po neuspelem zapisu lahko naslednji uspešen zapis odpravi stanje napake.
- Dodani `windows/offline-store-failures.test.mjs`: napaka shranjevanja, obnova po napaki, pravilno vrstni red čakajočih zapisov in preverjanje odvezane metode `flush`.
- GitHub Actions je za commit `72cb93a` poročal uspeh; preverjanje za `f6636d5` je bilo ob zadnjem vpogledu še v teku.
- Opozorilo: to je še vedno **razvojni prototip**, ne varna offline prijava ali končna poslovna shramba. `main` ni spremenjen in poslovnih podatkov nismo spreminjali.

### Pomembna odprta tveganja

- Obstoječi `index.html` še vedno zapisuje nešifrirane podatke v `localStorage`; šifrirani odsev ne odpravlja tega tveganja.
- Obstoječe priponke v IndexedDB še vedno zahtevajo ločeno šifrirano shranjevanje in offline vrsto.
- Testi se izvajajo na testnih podatkih, ne v pravem brskalniku ali na napravah.

## Lokalna seja – nadaljevanje
- Prejšnji testni zagon 47409639286 je uspešen.
- Zapiranje lokalne seje je idempotentno in počaka na čakajoče zapise; neuspešen zapis se sporoči klicatelju.
- Dodana dva testa lokalne seje (8871048); rezultat novega CI še ni potrjen.
- Pregled index.html potrjuje, da nešifrirani localStorage še vedno vsebuje poslovne podatke, baseline in konfliktne kopije. Odstranitev zahteva celovito migracijo, ne samo zamenjave posameznega zapisa. Produkcija nespremenjena.

## Zaščita pred sočasnimi lokalnimi zapisi
- CI 47409946221: uspešen.
- Dodan Web Locks ekskluzivni zaklep po uporabniku in originu za razvojno šifrirano sejo; ob nedostopnem API se seja ne odpre.
- Dodana testa zaklepa, posodobljen predpomnilnik razvojnega zaslona. Dejanski brskalniki in mobilni WebView še niso preverjeni.
- Produkcijska shramba in prijava ostajata nespremenjeni; celovita migracija še ni izvedena.

## Migracija in priponke
- Migracijski testi po popravku vrstnega reda JSON polj: CI 47410627908 uspešen.
- Prva aktivacija razvojnega šifriranega odseva vključuje preverjeno migracijo; legacy podatki ostanejo.
- Dodan offline-attachment.mjs: AES-GCM šifriranje vsebine in metapodatkov, vezava na uporabnika in ID priponke. Dodani testi napačnega gesla, identitete, spremenjene vsebine in obnove bajtov.
- Modul še ni povezan z obstoječo IndexedDB shrambo ali prenosom priponk. Velike datoteke zahtevajo preizkus porabe pomnilnika. Produkcija nespremenjena.


## 7. 12. 2026 – testna izdaja računov
- Commit c853c554d0d40e1c5183cab053a996cd1f96f8f4: CI 206, Electron smoke 147 in namestitvena postopka 175/170 uspešni.
- Preverjena simulirana izdaja prek programskega vmesnika, ne dejanski klik ali fizični napravi. Testno okolje windows-test; produkcija ni spremenjena.
- Pred izdajo: preveriti vse module glede na spletno aplikacijo, dejansko prijavo, offline zagon, obnovitev konfliktov, Gmail/Drive, tisk/PDF, priloge in posodobitve. Testni namestitveni program še ni končna izdaja.

## Kontrolne točke pred končno izdajo
- CI 222 uspešen; Electron 157 uspešen za simuliran offline zagon in ponovno prijavo.
- Projekti, stranke, mere, predloge, cenik, koledar, stroški, nakupovalni listek: preveriti dejanske obrazce, tisk in ponovno odpiranje.
- Ponudbe/računi: preveriti DDV, popuste, prenose, QR, PDF, številčenje in produkcijski RPC pred prehodom iz testa.
- Fotografije: preveriti dejanski prenos, offline zagon, imena datotek in brisanje na dveh napravah.
- Gmail, Drive, Google OAuth: niso potrjeni v Windows; preveriti ločene uporabnike, dovoljenja in trajnost povezave.
- Globalni iskalnik, koš, nastavitve, obvestila: preveriti enakovrednost spletni aplikaciji.
- Namestitev, podpis, posodobitve, obnovitev, fizični Windows računalniki: obvezna končna preverjanja.
- Nobena nepreverjena funkcija se ne šteje kot zaključena. Produkcijska veja ostane nespremenjena.

## Zahteva lastnika: popolna enakovrednost produkciji
Referenca je main/index.html (blob fff10bad907900c1f4693a57c754afbeb91bad86). Razvojni index.html 1caceb3e91d507351e994ff1fcd43c4ed825cf83. Primerjava po odstranitvi razvojnega popravka DDV: razlike zahtevajo pregled. Pred izdajo preveriti vse funkcije prek dejanskega UI, ne samo prisotnosti kode. Brez odstranjevanja funkcij ali samovoljnih sprememb videza. Odstopanja (offline, avtentikacija, tisk, spletne integracije) dokumentirati in preveriti. Produkcijske podatke in main pustiti nedotaknjene.

## 7. 12. 2026 – PDF in QR
- Commit 758dd91: CI 237, Electron smoke 179, namestitvena postopka 208/203 uspešni. Lokalna QR knjižnica in osnovni PDF izpis delujeta v avtomatiziranem Electron okolju.
- Commit 4dcf950: test zdaj odpre dejansko skupno predlogo testnega računa, počaka na naloženo QR sliko in izdela PDF. Samodejni sistemski tisk je izključen samo v testu. Rezultat novega CI še ni potrjen.
- Fizično skeniranje UPN, vizualna primerjava PDF in dejanska prijava Google/Gmail/Drive ostajajo odprti. Brez posega v produkcijo ali poslovne podatke.

## 7. 12. 2026 – potrditev PDF in priprava Google prijave
- Commit 4dcf95091623a985c91908dc1cc32a71ba3f7a2d: CI 238, Electron smoke 180 in namestitvena postopka 209/204 uspešni. Dejanska skupna predloga testnega računa se odpre, QR slika se naloži in Electron izdela PDF. Fizično skeniranje in vizualna primerjava še nista potrjena.
- Commit e0c4aeb26177b726d1e8acc519c40d59a61afd7b: dodani izolirani testi prevzema Google seje, preverjanja identitete in odobritve ter čiščenja neuspešne seje. Novi CI še ni potrjen. Testi uporabljajo izmišljene žetone; Google OAuth v brskalniku še ni povezan.
- Naslednje: varen PKCE povratni kanal iz zunanjega brskalnika, povezava obstoječih Gmail/Drive funkcij brez dostopa do produkcijskih podatkov. Brez sprememb main ali nastavitev Google.

## 7. 12. 2026 – običajni zagon nameščene razvojne aplikacije

Izhodišče ee23cf3: Actions 248 (razvojni testi), 190 (Electron) ter gradnji 214 in 219 so uspešni. Lokalna ponovitev: 114/114. Namestitveni manifest je kljub predhodnim zelenim gradnjam izpuščal google-preload.cjs in google-loopback.cjs. Obe datoteki sta zdaj vključeni. Običajni zagon odpre prijavo za skupni poslovni vmesnik v okolju windows-test. Stari tehnični demo ostane dosegljiv z --offline-demo. Ikona namestitvenega programa izvira iz kamenZAGI.svg. CI za NSIS zdaj preveri še tiho namestitev, običajni zagon, zaklenjen zaslon in dejanski lokalni povratni kanal iz nameščenega paketa. Pri tem ne odpre Google računa.

V Supabase so ob pregledu aktivne funkcije gmail-api (17), drive-backup (16) in poslovna-obvestila (2). Opravilo zagorc-drive-backup je aktivno, uporablja preverjanje Europe/Ljubljana, zadnji zabeleženi uspeh je bil 7. 12. ob 11.49 po lokalnem času. To ni dokaz vsebine PDF ali obnove. V app_users so trije zapisi, čeprav sta pričakovana dva uporabnika. Lastnik naj preveri seznam odobritev. Pregled je bil samo bralen.

## 7. 12. 2026 – seja, skupni Gmail in Drive v namizni aplikaciji

Na prijavnem zaslonu je mogoče izbrati »Ohrani prijavo na tem računalniku«. Osebni obnovitveni žeton se po odobritvi shrani v šifrirano shrambo, ki jo odklene lokalno geslo. Ob nadaljevanju je obvezno spletno preverjanje identitete in članstva v app_users. Odjava pozabi lokalni žeton in zaključi sejo na tej napravi. Lokalno odklepanje poslovnih podatkov je dostopno tudi ob nedosegljivem strežniku, ko sistem še vedno kaže omrežno povezavo.

Namizni Gmail uporablja isti prikaz, urejevalnik, podpis, PDF-je in preklic pošiljanja kot spletni index.html. IPC kliče samo dovoljeni funkciji in dejanja, preveri glavno okno in izvor ter posreduje uporabniško sejo strežniški funkciji. Knjižnici za PDF sta v paketu, pošta se poveže v zunanjem brskalniku. Drive v razvojnem delovnem prostoru ponuja preverjanje stanja poslovne kopije. Ročno kopiranje testnih izrisov v poslovni Drive ni vključeno. Produkcijska pot za kopiranje ostane v spletni aplikaciji.

Lokalno preverjeno: test PKCE s pravim SDK Supabase 2.120.0, resničnim lokalnim HTTP povratnim kanalom in simuliranim ponudnikom, šifrirana obnova in menjava žetona, zavrnjen in zamenjan račun, dovoljeni klici Gmail/Drive. Electronov poslovni preizkus na Linuxu je uspešno opravil dejanske klike od projekta do PDF/QR, fotografije, koš, koledar in ponovni zagon. Ločen Electronov preizkus z --fixture-only potrjuje offline odklepanje, spremembo projekta in nadaljnjo sinhronizacijo po ponovni prijavi. npm audit je za zaklenjene odvisnosti vrnil 0 znanih ranljivosti. Za fizični napravi in dejanski Google račun je potrebna ločena potrditev.

## 8. 12. 2026 – računi, plačila in nadaljevanje prijave

- V obstoječi produkcijski kodi premik izdanega računa v koš zmanjšuje številke vseh poznejših računov. Obnovitev iz koša dodeli novo številko. Razvojna veja zdaj ohrani vse številke in pri zgodovinskem konfliktu pusti dokument v košu za razrešitev. Ročen popravek še vedno zahteva potrditev in ohrani zgodovino. Običajna testna izdaja upošteva tudi koš in prejšnje številke ter nastavi Poslano in issuedAt.
- Predlagana migracija 20261208051816_preserve_issued_invoice_numbers ohrani podpis strežniškega RPC, preverjanje članstva in zaklep poslovne vrstice. Preprečuje nova podvajanja, tudi pri neposrednem shranjevanju in po spremembi številke. V izoliranem PostgreSQL so preverjeni zavrnitev neodobrene izdaje, ponovitev, zastarela revizija, koš, popravljena številka in zavrnjen dvojnik. Migracija še ni nameščena. Pred morebitno objavo lokalno ponoviti SQL-test, preveriti obstoječe kolizije brez sprememb in shraniti trenutno definicijo RPC. Umik neobjavljene spremembe je revert razvojnega commita. Pred namestitvijo v produkcijo je potrebna izrecna odobritev lastnika.
- Domov in podrobni pregled plačil zdaj uporabljata isto izločitev povezane plačane ponudbe kot Poročila. Pri obrnjeni obveznosti se znesku v pregledih ne prišteje DDV. Ločen pregled vseh plačanih ponudb še naprej vsebuje vse ponudbe.
- Skupni zaslon Nastavitve se odpre tudi pri starejši poslovni zbirki brez podatkov podjetja. Popravek testa MIME prebere dejansko PDF-priponko z glavo Content-Disposition in čeznjo potrdi format PDF. Electronov end-to-end preizkus na Linuxu z izmišljenim računom je uspel od gumba Prijava z Google prek lokalnega povratnega kanala, prejete/poslane pošte, osnutkov in koša do HTML sporočila, odgovora, podpisa, PDF ponudbe, razveljavitve ter simuliranega pošiljanja, prikaza zadnje Drive kopije, ponovnega zagona, obnovljene seje in odjave. Odjava zapre tudi možnost lokalnega odklepanja do naslednje spletne prijave.

## 8. 12. 2026 – ponovitev namestitvenega preizkusa NSIS

- Zagon 47993873553 je izdelal EXE in ga namestil; odpovedal je šele preizkus nameščenega zagona. Iskanje gumba »Prijava z Google« ni bilo omejeno na namizno prijavno okno in je lahko prej zadelo spletni gumb »Prijava z Google računom«. Test zdaj čaka na točno določen gumb znotraj odprtega modalnega okna; če se okno ne odpre, preizkus še vedno odpove.
- Preizkus preveri tudi vsebovane pakirane knjižnice, da Escape ne odklene zaslona, zavrnitev lokalnega odklepanja brez predhodne prijave, lokalni povratni kanal ter zapiranje in ponovni zagon istega profila. Uporablja izmišljeno identiteto in ne odpre Google računa.
- Odprto: potrditi ponovitev v Windows Actions; nato ločeno preveriti dejansko Google prijavo, obnovo seje, odobritev ter sinhronizacijo samo na izoliranem strežniku. Fizična naprava in vizualni prikaz ikone še nista preverjena. Produkcije se popravek ne dotika.

## 8. 12. 2026 – osvežitev Google seje med preverjanjem odobritve

- Test je ponovil primer, ko se je sejni žeton zamenjal med preverjanjem članstva in je zahteva za Gmail ali Drive prejela stari žeton. Klic zdaj uporabi sveži žeton šele po ponovnem preverjanju istega odobrenega računa.
- Regresijska testa preverita rotacijo žetona in menjavo računa med preverjanjem; pri menjavi se klic Gmail/Drive ne izvede. Na izolirani veji je bilo uspešnih 126/126 testov, vključno s simuliranim PKCE prek lokalnega povratnega naslova. Preizkus z dejanskim Googlovim računom ni izveden.
- Pred dejanskim testom: uporabiti izoliran Supabase projekt, preveriti povratni naslov za natančno pot loopback in ločena sintetična računa. Ne preverjati z branjem prave pošte ali pisanjem v poslovni Drive.

## 8. 12. 2026 – potrjena namestitev in preizkus izdajanja

- Windows Actions [217](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996477400) je namestil EXE in potrdil običajni zagon, zaklenjeno modalno prijavo, zavrnitev lokalnega odklepanja brez predhodne prijave, prijavni povratni kanal, zapiranje in ponovni zagon. Gre za Windows CI, ne fizični računalnik ali pravo Google prijavo.
- Razvojni testi [251](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996571505): uspešni; lokalno 126/126. Linux Electron s sintetičnim računom je ponovil Gmail, PDF, razveljavitev, status Drive, šifrirano nadaljevanje prijave in odjavo.
- Windows Gmail pri izgubljenem ali neveljavnem odgovoru ne trdi, da je pošiljanje uspelo ali propadlo: pred ponovitvijo prikaže navodilo za pregled mape Poslano. Brez samodejnega ponavljanja pošiljanja.
- V izoliranem PostgreSQL 17 je [izhodiščni test](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996549743) potrdil ponovno uporabo številke trajno odstranjenega računa. Dodana je trajna rezervacija številke. [Ponovitev](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996721996) potrdi dve sočasni seji, ponovitev izdaje, arhiv/obnovo, ohranitev številke po brisanju ter zavrnitev ročne podvojitve. Načrt namestitve in povrnitve: `docs/invoice-numbering-rollout.md`. Migracija ni nameščena v produkciji.
- Samo bralno: zadnja uspešna nočna kopija je zabeležena 8. 12. ob 02:00:07 po slovenskem času, brez zabeležene napake. Obnova in enakost PDF-jev s tiskom ostajata nepreverjeni.
- Naslednje: preveriti najnovejši paket na Windows in uporabiti ločen backend za resnično prijavo ter delo na dveh napravah. Noben testni zapis, pošta ali datoteka ni bila poslana v poslovne sisteme.

## 8. 12. 2026 – šifrirane priponke in ločena prijavna konfiguracija

- Namizna različica ne uporablja več nešifriranih spletnih shramb za poslovne zapise ali priponke. Fotografija, dodana pred shranitvijo projekta, se premakne v pravi projekt skozi šifrirano shrambo in ohrani ID. Linux Electron je potrdil prenos, obnovo po ponovnem zagonu in odsotnost sintetičnih poslovnih podatkov v nešifriranih shrambah. Windows CI mora to ponoviti. Kazalo računa za lokalno odklepanje ni poslovni zapis ali prijavni žeton.
- Dodana je stroga ločena konfiguracija za Google integracijski test: samo izrecno določen lokalni ali dovoljen testni naslov, javni anon ključ in ločen prostor za sejo. Lokalni test uporablja pravi Supabase SDK in resnični lokalni PKCE povratni kanal, vendar simulira ponudnika. Konfiguracijo je treba še povezati v Electronovo glavno nit, CSP ter Gmail/Drive storitve pred dejanskim testom; trenutno ne vključuje prave prijave.
- Namestitveni [218](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996571564) za fab750e je uspešen; v zavihku Artifacts je razvojni EXE. Ni končna izdaja. Pri istem commitu je Windows Electron [193](https://github.com/davidzagi-dr/vsena-1/actions/runs/47996571447) obstal pri čakanju na preklic Gmaila. Preizkusa preklica in priprave PDF sta zdaj ločena, oba ostajata obvezna in Linux ponovitev je uspešna. Pri neuspešni pripravi PDF test izpiše zadnje obvestilo aplikacije.

## 8. 12. 2026 – ločen namizni preizkus Google povezave

- Predhodni commit `5b44bc1` je prestal [razvojne teste 253](https://github.com/davidzagi-dr/vsena-1/actions/runs/47997042328), [Windows Electron 195](https://github.com/davidzagi-dr/vsena-1/actions/runs/47997042342) in [nameščeni Windows zagon 220](https://github.com/davidzagi-dr/vsena-1/actions/runs/47997042358). Zadnji preverjeni razvojni EXE je v razdelku Artifacts namestitvenega zagona. Ni končna izdaja.
- Razvojni paket lahko zdaj izrecno veže Google prijavo, Gmail/Drive, dovoljeni omrežni naslov in svoj šifrirani profil na isto ločeno okolje. Manjkajoča ali neveljavna konfiguracija ne preklopi na privzeti strežnik. Običajne razvojne nastavitve ostanejo enake; produkcija ni spremenjena.
- Določitev ločenega paketa se opravi **ob gradnji** z `KAMENZAGI_INTEGRATION_BUILD=1`, `KAMENZAGI_ISOLATED_ORIGIN` in javnim ključem `KAMENZAGI_ISOLATED_PUBLIC_KEY`. Za gostovan ločen projekt mora biti natančni naslov izrecno naveden tudi v `KAMENZAGI_ALLOWED_STAGING_ORIGIN`. Ne uporabljaj poslovnega projekta ali poslovnih računov.
- Lokalno je uspešnih 142 razvojnih testov. `node windows/isolated-google-smoke.cjs` je v Linux Electronu s pravim SDK-jem in sintetičnim lokalnim strežnikom potrdil PKCE povratni kanal, odobritev, nalaganje podatkov ter Gmail in Drive status. Drugi lokalni naslov je blokiran. Dodana je ponovitev v Windows CI; to še ni dejanski Google račun ali preizkus sinhronizacije v dveh računih.
- Naslednji korak: proti ločenemu strežniku preveriti dve sintetični identiteti, odobritev in ponovno povezavo z ohranitvijo fotografije ter nasprotnimi urejanji. Dejanski Google račun zahteva ločeno OAuth konfiguracijo. Poslovna pošta, Drive in produkcijska baza ostanejo nedotaknjeni.

## 8. 12. 2026 – dve ločeni seji, fotografija brez povezave in pregled konflikta

- Predhodni paket `fcb2cdb` je prestal [Windows Electron 196](https://github.com/davidzagi-dr/vsena-1/actions/runs/48005428084), [razvojne teste 254](https://github.com/davidzagi-dr/vsena-1/actions/runs/48005428196) in oba preizkusa namestitve ([221](https://github.com/davidzagi-dr/vsena-1/actions/runs/48005428178), [225](https://github.com/davidzagi-dr/vsena-1/actions/runs/48005428044)). Zadnji potrjeni razvojni EXE: Artifacts zagona 221; ni končna izdaja.
- Odpravljen je primer, ko je obrazec takoj izpraznil seznam izbranih datotek, namizna vrsta pa ga je prebrala šele pozneje. Aplikacija je sporočila, da je shranila fotografije, čeprav ni shranila nobene. Zdaj prevzame seznam takoj, preden obrazec izprazni vnos.
- Razširjeni Electron preizkus na ločenem lokalnem HTTP strežniku preveri dve sintetični identiteti, zavrnitev neodobrenega uporabnika in ločena Gmail statusa. Projekt in fotografija preživita ponovni zagon brez povezave. Po prijavi v omrežje se ohranita oba ločena projekta; fotografija se prenese enkrat, tudi če se po shranitvi izgubi odgovor prenosa. Potrditev pride iz primerjave prenesene vsebine. Pri urejanju iste lokacije projekta po ponovnem zagonu ostaneta obe različici na voljo v pregledu konflikta.
- Naslednje: ponoviti razširjeni scenarij v Windows CI; preveriti prenos fotografije tudi na drugi napravi in razrešitev konflikta. Dejanska Google prijava in uporaba Gmaila ter obnova kopije Drive niso potrjene. Uporabiti ločen Google/Supabase projekt oziroma lokalne podatke, brez posega v produkcijo.

## 8. 12. 2026 – prenos slike na drugi profil in ročna razrešitev

- Commit `0637655` je prestal [razvojne teste 255](https://github.com/davidzagi-dr/vsena-1/actions/runs/48014552896) in namestitev [222](https://github.com/davidzagi-dr/vsena-1/actions/runs/48014552770) ter [226](https://github.com/davidzagi-dr/vsena-1/actions/runs/48014552846). Razvojni EXE je v Artifacts zagona 222. [Windows Electron 197](https://github.com/davidzagi-dr/vsena-1/actions/runs/48014553089) je potrdil prijavo in prvi prenos fotografije, ni pa končal preizkusa konflikta pred omejitvijo časa. To ni uspešen celoten zagon.
- Nadgrajeni preizkus izrecno prekine samo sintetični proces s shranjenim konfliktom, namesto da bi čakal na običajno zapiranje, ki ga aplikacija blokira med nerešenim konfliktom. Ohrani ločen preizkus običajnega zapiranja po razrešitvi. Izpiše trenutno fazo in ob zastoju odpove brez čakanja na omejitev celotnega opravila.
- Preizkus preveri tudi bajte fotografije na drugem profilu in posledico uporabnikove izbire v pregledu konflikta: potrjena različica se pošlje, drugi projekt ostane nedotaknjen in fotografija se ne podvoji.
- Starejši preizkus oblačnega zaslona zdaj vedno prestreže anonimne klice z lokalnim odgovorom 403. Pred tem je izvedel anonimni bralni klic, ki se je končal s 401. Nove ponovitve ne gredo do produkcijskega API-ja in niso potrditev dejanskega produkcijskega RLS.
- Lokalni Linux Electron je preizkus razrešitve, prenosa slike in oba običajna zapiranja opravil uspešno. Uspešen je tudi izolirani oblačni preizkus; 142/142 razvojnih testov.
- Naslednje: preveriti Windows ponovitev; nato preveriti prvotna imena priponk ob prenosu na drugi profil in nadaljevati ločen preizkus Gmaila ter obnove Drive.

## 8. 12. 2026 – izvirna imena priponk med napravama

- Nove priponke v ločenem delovnem prostoru obdržijo uporabniško ime datoteke tudi na drugem profilu. Ključ v shrambi ostane isti ID, zato se ponovitve in zaznamki brisanja ne spremenijo. Ime se prebere pri prvem prenosu iz [informacij o objektu](https://supabase.com/docs/reference/javascript/file-buckets-info). Imena nikoli ne uporabimo kot pot. Stare priponke brez imena v metapodatkih ostanejo dostopne pod ID; izvirnika za nazaj ni mogoče zanesljivo ugotoviti.
- Linux Electron s sintetičnim strežnikom je preveril dejanski paket prenosa ter enako ime in bajte na drugem profilu. 144/144 razvojnih testov, tudi Unicode, stare priponke, neveljavna imena in ponovni poskus po napaki pri metapodatkih. Windows CI in dejanski gostovani Google/Supabase ostajata za preverjanje. Noben poslovni zapis ali kopija ni bila spremenjena.

## 8. 12. 2026 – obnovljivi zapisi in ponovni zagon po prekinitvi na Windows

- Pri [Windows Electron 198](https://github.com/davidzagi-dr/vsena-1/actions/runs/48022591814) je druga naprava prebrala priponko, vendar je po prisilni prekinitvi glavnega procesa ostalo odprtih več procesov Electron. Ponovno odpiranje IndexedDB je vrnilo napako. Windows preizkus zdaj ustavi celotno drevo svoje testne instance, ne samo nadrejenega procesa. Ne briše ali ponastavlja profila. Običajno zapiranje se še vedno preveri posebej. Dotlej je [nameščeni preizkus 224](https://github.com/davidzagi-dr/vsena-1/actions/runs/48022871122) potrdil običajni zagon in zapiranje; njegov razvojni EXE je v Artifacts.
- Dodan je avtomatiziran preizkus obstoječih obnovitvenih zapisov. Izvede obstoječe SQL definicije brez nameščanja urnika ali klicev na internet, izključno v prazni lokalni bazi. Preveri stare in nove urejevalne mere, vrstice računa pred in po premiku v koš, zavrnitev zastarele revizije, nespremenjene zapise brez dvojnikov, zasebnost obnovitvene sheme in 30-dnevno hranjenje referenc na odstranjene priponke. Zaključi z rollbackom.
- Preizkus je uspel v lokalnem vgrajenem PostgreSQL (PGlite); dodano CI opravilo ga ponovi v ločenem PostgreSQL 17. To ne potrjuje prenosa bajtov iz Google Drive, enakosti njegovih PDF-jev s tiskom ali dejanske obnove na napravi. Test ne piše v poslovno bazo ali Drive.
- Naslednje: preveriti oba CI izida. Za naslednji korak Drive uporabiti lokalni HTTP dvojnik in testne PDF-je ter preveriti prenos po bajtih, nespremenjeno ponovitev, ohranitev prejšnje različice in obnovo priponke v drugi izolirani zbirki.

**Potrditev CI:** [Windows Electron 200](https://github.com/davidzagi-dr/vsena-1/actions/runs/48023353133) je obnovil shranjeni konflikt po prekinitvi, potrdil prenos priponke z imenom in vsebino ter uspešno zaključil ročno razrešitev in zapiranje. Uspešna sta tudi [razvojni testi 258](https://github.com/davidzagi-dr/vsena-1/actions/runs/48023353457) in [preizkus obnovitvenih zapisov v PostgreSQL 17](https://github.com/davidzagi-dr/vsena-1/actions/runs/48023353344). [Razvojni paket 229](https://github.com/davidzagi-dr/vsena-1/actions/runs/48023353192) je zgrajen. To niso fizični računalniki ali dejanska Google prijava.

**Za naslednji pregled Drive:** koda zabeleži 30-dnevni rok pripetih revizij, vendar v pregledani funkciji še ni koraka za obravnavo poteklih vrstic zagorc_drive_pins. Ločeno od testa odstranjenih priponk: obstoječih kopij ali pripetih različic v poslovnem Drive ne spreminjaj brez odobritve.

## 8. 12. 2026 – izolirani preizkus datotek Drive

- [Nameščeni Windows preizkus 225](https://github.com/davidzagi-dr/vsena-1/actions/runs/48023353246) za `9e2accd` je uspešen. Razvojni EXE je v razdelku Artifacts, ne gre za končno izdajo.
- Koda kopiranja pred spremembo datotek ali map na Drive preveri, ali seznam vsebuje veljavne tiskalne PDF-je za vse ponudbe, račune in projekte z merami. Manjkajoči PDF ali napačen tip ne moreta povzročiti delno posodobljene kopije zaradi nepopolnega seznama. Prekinitev med samim prenosom še vedno zahteva varen ponovni poskus; ne šteje kot uspešna kopija.
- Štirje lokalni testi so z neresničnimi podatki in prestreženimi zahtevami preverili: točne bajte predhodno pripravljenih PDF-jev in slike; nespremenjeno ponovitev brez novih zapisov; ponovno uporabo mape po preimenovanju projekta; prejšnjo PDF-različico, pripeto pred prepisom; obnovo v drugo testno zbirko brez prepisa. Zavrnjeni so manjkajoč PDF, napačen MIME, nepopolna priponka in sprememba vira med kopiranjem. Dodana je ponovitev v CI; preizkus ne kliče pravega Google Drive niti Supabase.
- Stara različica je dosegljiva po vzorcu `revisions.get?alt=media` samo, če je pripeta ([dokumentacija Drive](https://developers.google.com/workspace/drive/api/guides/manage-downloads)). Preizkus potrdi rok v evidenci, ne dejanskega prenehanja hrambe pripete revizije. Naslednje: varna priprava ločenih Google/Supabase nastavitev in preverjanje dejanskega ponudnika, brez sprememb poslovnega računa ali kopij.

## 8. 12. 2026 – priprava ločenega dejanskega Google okolja

- [Drive CI 2](https://github.com/davidzagi-dr/vsena-1/actions/runs/48033770587) je uspešno ponovil sintetični prenos datotek in obnovitvene SQL teste.
- Funkciji Gmail in Drive lahko v ločenem projektu uporabita izrecno določen testni Supabase, HTTPS povratek in testne račune. Napačna, manjkajoča ali poslovna testna nastavitev ne preklopi na produkcijo. Gmail test uporablja bralno dovoljenje in izrecno zavrne pošiljanje ali spreminjanje pošte. Drive ponovno preveri identiteto testnega računa ob obnovi žetona in v izoliranem okolju zavrne urnik.
- Uspešnih je 6 lokalnih testov konfiguracije in dejanskih Edge obdelovalnikov s prestreženimi zahtevami, vključno z napačnim Gmail/Drive računom in odobreno testno identiteto. Navodila: `docs/google-isolated-check.md`. Gostovani ločeni projekt in prava testna računa še niso uporabljeni. Nobena funkcija ni nameščena v produkcijo.

## 8. 12. 2026 – prva kopija na praznem testnem projektu

- [Drive CI 3](https://github.com/davidzagi-dr/vsena-1/actions/runs/48034153691) za ločene Google nastavitve je uspešen. Med povezanimi Supabase projekti je samo poslovni kamenZAGI, zato dejanske Google prijave in testnega Drive prenosa na gostovanem projektu nisem izvedel.
- Migracija `20261208104157_drive_readable_checkpoint_bootstrap` omogoči prvi uspešni zapis brez prejšnje kopije. Označevalnik je interni zapis v bazi, ne Drive datoteka. Preizkus potrdi, da ne pride v čiščenje oddaljenih različic. Obstoječi pravi Drive ID ostane nespremenjen.
- V izoliranem PostgreSQL (PGlite) so uspešni zavrnitev napačne revizije ali manjkajočega dovoljenja za zagon, prvi uspešen zapis, nespremenjena ponovitev, prehod na stari format in prejšnji testi obnove. Simulirani preizkus datotek zdaj začne brez prejšnje kopije. Migracija ni nameščena v produkcijo; CI jo preveri v prazni bazi PostgreSQL 17.
- Naslednje: ponoviti SQL CI in nadaljevati s preverjanjem finančnih obrazcev, dokler ni na voljo ločen Google projekt z namenskimi testnimi računi.

## 8. 12. 2026 – finančni obrazec na namizju

- [Drive CI 4](https://github.com/davidzagi-dr/vsena-1/actions/runs/48042465761) je potrdil prvo kopijo brez prejšnjega zapisa, idempotentno ponovitev in obstoječe obnovitvene teste v praznem PostgreSQL 17. Migracija ni nameščena v produkcijo.
- Preizkus dejanskega obrazca je pokazal, da »Prekliči« na računu odpre ponudbe. Po popravku se vrne na seznam računov, pri ponudbi pa ostane seznam ponudb.
- Linux Electron je skozi dejanski obrazec preveril vnos stranke, postavko iz cenika in ročno postavko, 10-odstotni popust, stopnji 22 % in 9,5 %, znesek pri obrnjeni obveznosti, zahtevo po ID za DDV ter tisk in obstoj osnutka po ponovnem zagonu. Osnutek ni dobil številke. Uspešnih je tudi 144 razvojnih testov. Poznejše izdaje, plačila in primerjavo pregledov ponoviti v nadaljnjih uporabniških preizkusih.

## 8. 12. 2026 – od ponudbe do plačanega računa

- Razširjeni namizni preizkus izpolni dejanski obrazec ponudbe, prenese znesek s popustom v račun in ga izda prek gumba. Številko dodeli izolirani testni strežnik; plačilo zabeleži datum in potrdi povezano ponudbo.
- Ko je ista povezana ponudba tudi označena kot plačana, jo Domov in podrobni pregled ne prištejeta k že plačanemu računu. Poročila ločeno pokažejo pričakovani znesek brez DDV. Lokalni Linux Electron je preizkus uspešno ponovil, vključno s ponovnim zagonom in sinhronizacijo brez povezave. Ni šlo za izdajo poslovnega računa ali za dejansko plačilo.
- Naslednje: preveriti Windows CI, nato zaključene projekte, brisanje in obnovitev številčenih računov skozi prikaz; nadaljevati s preostalimi obrazci in uporabniškimi preizkusi.

## 8. 12. 2026 – koš in izdajanje brez ponavljanja številk

- [Windows Electron 201](https://github.com/davidzagi-dr/vsena-1/actions/runs/48042701040) in [nameščeni Windows preizkus 226](https://github.com/davidzagi-dr/vsena-1/actions/runs/48042701028) sta potrdila popravljeni obrazec računa. Razvojni EXE je v Artifacts namestitvenega zagona.
- Razširjeni namizni regresijski test premakne izdan sintetični račun v koš, izda naslednjega in nato obnovi prvega. Na seznamu ostaneta `002` in `001`; obnovljeni račun ohrani stanje plačila. Test čaka tako na odgovor testnega strežnika kot na dejanski prikaz številke. Lokalni Linux Electron je preizkus opravil; produkcijska migracija številčenja ni bila nameščena.
- Naslednje: ponoviti preizkus na Windows; nadaljevati z dejanskimi vnosi stroškov, cenika, nastavitev in z zaključevanjem projektov. Za dejansko Google prijavo še manjka ločen gostovani projekt.

## 8. 12. 2026 – zaključeni projekti, stroški, nastavitve in cenik

- [Windows Electron 203](https://github.com/davidzagi-dr/vsena-1/actions/runs/48043333663) je potrdil izdajo naslednje številke po premiku računa v koš ter obnovo stare številke in statusa. [Nameščeni Windows preizkus 228](https://github.com/davidzagi-dr/vsena-1/actions/runs/48043333840) je uspel; razvojni EXE je v Artifacts.
- Novi preizkusi uporabljajo dejanske obrazce in gumbe v skupni namizni aplikaciji. Zaključitev projekta ga umakne iz aktivnih in koledarja; ponovno odprtje ga vrne v koledar. Dodan znesek s slovensko decimalno vejico se po urejanju upošteva enkrat tako v stroških podjetja kot v poročilu projekta.
- Spremenjena privzeta stopnja DDV in nova cena iz cenika se uporabita na novem računu, ne spreminjata starega osnutka. Strošek, nastavitve in cenik preživijo ponovni zagon v šifrirani shrambi; test tudi preveri, da izstopajoče vrednosti niso berljive v surovem zapisu.
- Linux Electron in vseh 144 enotskih testov je uspešnih. Windows CI ponovi razširjeni scenarij. Prikaz upravljanja uporabnikov namerno ni označen za opravljen: lokalni predogled ni skrbniška seja. Naslednje: preveriti izolirani zaslon Uporabniki in dokončati osebna obvestila.

## 8. 12. 2026 – osebne nastavitve obvestil na skupni napravi

- Če naprava ne more vzpostaviti potisne naročnine, uporabnik vseeno lahko spremeni vseh šest osebnih pravil. Naprava, že naročena na aktivna obvestila drugega uporabnika, ne prekliče njegove naročnine in ne razkrije njegove identitete.
- Linux Electron je skozi dejanski obrazec pri blokiranem servisnem delavcu shranil izklop pomembnih opravil, štiri dni in uro 10:45. Simulirano zasedeno napravo je prikazal brez gumba za zamenjavo naročnine. Izolirani test dejanske Edge funkcije je potrdil ločene nastavitve dveh sintetičnih uporabnikov, zavrnitev neodobrenega uporabnika in odsotnost zunanjih zahtev. Ločeno sta preverjena prehoda ure v Sloveniji, zamuda računov in osebni izklop.
- Funkcija ni objavljena. Ni bilo dejanskega preizkusa potisnih obvestil v Windows/iOS. Naslednje: preveriti Windows CI, dodati zaščiten namizni prikaz osebnih pravil in dostavo z odpiranjem pravega zapisa; v ločenem okolju preveriti tudi skrbniški zaslon Uporabniki.

## 8. 12. 2026 – izbirna namizna obvestila

- [Windows Electron 205](https://github.com/davidzagi-dr/vsena-1/actions/runs/48054119535) in [nameščeni Windows preizkus 230](https://github.com/davidzagi-dr/vsena-1/actions/runs/48054119440) sta potrdila prejšnji popravek spletnih osebnih nastavitev brez prepisovanja druge naročnine.
- Namizna aplikacija zdaj ponudi vklop za posamezni račun na tem računalniku. Šest pravil in zgodovina izpisanih obvestil sta v ločeni šifrirani shrambi. Prihajajoči projekti, roki, opravila, pomembna opravila in zapadli računi uporabljajo iste slovenske časovne izračune kot splet; neuspelo kopijo lahko preveri le povezana, pooblaščena seja. Osnutki, razveljavljeni in plačani računi se ne upoštevajo.
- Obvestilo na zaklenjenem zaslonu ne vsebuje imena stranke ali projekta. Klik v trenutni odklenjeni seji odpre obstoječi projekt, račun, opravilo ali Nastavitve; ne zapre odprtega obrazca. Stara seja po odjavi, zaprtju ali ponovnem nalaganju ne more odpreti zapisa. Uporabnik obvestila vključi sam. Namizni preizkus uporablja dejanski Electron IPC in simulira sistemski prikaz; fizični Windows in obvestila pri zaprti aplikaciji še niso potrjeni oziroma niso izvedeni. Spletna in namizna pravila se ne sinhronizirajo.
- Lokalni izolirani Electron je uspešno preizkusil klik na pravi projekt in ločeno stanje drugega računa. Uspešnih je 149 enotskih testov in ločeni preizkusi Edge.
- Preostalo: ponoviti razširjeni namestitveni in Windows CI, preveriti skrbniški zaslon Uporabniki v izoliranem okolju ter nadaljevati s preverjanjem pristnosti samodejnih posodobitev. Nobena funkcija Supabase ni bila nameščena v produkcijo.

## 8. 12. 2026 – skrbniški zaslon

- [Windows Electron 206](https://github.com/davidzagi-dr/vsena-1/actions/runs/48064179191), [nameščeni Windows preizkus 231](https://github.com/davidzagi-dr/vsena-1/actions/runs/48064179193) in [Drive CI 5](https://github.com/davidzagi-dr/vsena-1/actions/runs/48064179258) so uspešni. Namizni preizkus uporablja simulirano sistemsko obvestilo, ne fizične naprave.
- Splet in izolirana namizna različica uporabljata isti zaslon Uporabniki. Izolirani Electron je skozi dejanski zaslon odobril sintetični račun, ki se prej ni mogel prijaviti; skrbnik je nato odobril in preklical dostop drugemu sintetičnemu računu. Ne-skrbnik ni prejel seznama, skrbnik nima gumba za odvzem svojega dostopa, produkcijski uporabniki niso bili odprti ali spremenjeni. Namizno upravljanje v običajnem paketu še ni omogočeno.

## 8. 12. 2026 – podpis posodobitev

- Dodano preverjanje podpisanega manifesta Ed25519 in prenosa točno teh podpisanih bajtov po SHA-256. Testi zavrnejo neznani ključ, spremenjeni ali zastareli manifest, napačen kanal oziroma arhitekturo, preusmeritev, starejšo različico, spremenjeno vsebino in nepopoln prenos. Za ponovni pregled datoteke tik pred namestitvijo je na voljo namenska funkcija. Uspešnih je 155 enotskih testov. Navodila so v `docs/windows-update-trust.md`.
- Preverjanje še ni priključeno na samodejno namestitev in nima produkcijskih ključev ali distribucijskega strežnika. Naslednje: preveriti Windows CI, dodati zaščiten razvojni potek za preverjanje prenosa in stanje pred ponovnim zagonom; Windows Authenticode, namestitev in povrnitev preizkusiti ločeno. Ni izdaje ali spremembe produkcije.

## 8. 12. 2026 – varni pogoji za namestitev in preizkus nadgradnje

- [Windows Electron 208](https://github.com/davidzagi-dr/vsena-1/actions/runs/48074148396) in [nameščeni Windows preizkus 233](https://github.com/davidzagi-dr/vsena-1/actions/runs/48074148382) sta potrdila prejšnji sklop. Skupni skrbniški zaslon je v namizni različici omejen na izolirane pakete.
- Uveden je še ločen pregled podpisa Windows Authenticode: zahteva veljaven rezultat operacijskega sistema in natančni SHA-256 prstni odtis založnikovega certifikata. Prenos je veljaven samo, če gre za novejšo datoteko, ki je prestala podpisani manifest; ni prenosa ali zagona, če manjka ustrezna konfiguracija.
- Razvojni koordinator ustavi urejanje, zahteva potrjeno trajno shranjevanje, ponovno preveri datoteko in pred zagonom zapiše obnovitveno stanje brez poslovnih podatkov. Uspešen zagon namestitvenega procesa še ni potrjena posodobitev; šele zagon nove različice in uspešen pregled profila jo označita za zdravo. Napaka sprosti urejevalnik in ne poseže v šifrirani profil. Primer preizkusa: Windows zavrne nepodpisano datoteko; lokalna simulacija poleg tega preverja napačnega založnika, blokiran zapis, spremembo prenosa in neuspešen zagon.
- Nadgradnja razvojnega NSIS zdaj v CI najprej namesti starejši sintetični paket. Po vnosu projekta in fotografije brez povezave v isti cilj namesti novejšega in z istim testnim profilom preveri različico, projekt, stranko, ime in bajte fotografije. Sledi obstoječi preizkus prijavnega okna in ponovnega zagona. Isti scenarij z dvema dejansko zapakiranima Linux različicama je uspešen; Windows NSIS mora potrditi CI. Lokalno je uspešnih 161 testov, en test podpisa se izvaja samo na Windows.
- Samodejni zagon namestitve v aplikaciji ostaja izključen. Ni podpisanega produkcijskega EXE, distribucijske domene ali samodejne povrnitve, zato je treba po preizkusu NSIS pripraviti zaščiten zagon, ohranitev prijave v izolirani nameščeni različici in preverjeno obnovitev. Ni sprememb produkcije.

## 8. 12. 2026 – ohranitev seje in varna priprava okna

- [Nameščeni Windows preizkus 234](https://github.com/davidzagi-dr/vsena-1/actions/runs/48085096997) je uspešno izvedel dejansko NSIS nadgradnjo od sintetične različice 0.0.0 do 0.1.0. Projekt in fotografija iz offline vnosa sta ostala v šifriranem profilu. Isti zagon je na Windows preveril še zavrnitev nepodpisane datoteke in običajni zagon prijavnega zaslona.
- V izoliranem oknu je dodana zaščita pred posodabljanjem med odprtim obrazcem ali konfliktom. Pokrov ustavi urejanje pred čakanjem na trajni zapis; če zapis ne uspe, se sprosti. Priprava ne odpira ali zaganja namestitvene datoteke.
- Izolirani preizkus SDK je razširjen s ponovno uporabo šifrirano zapomnjene prijave po ponovnem zagonu, z rotacijo sintetičnega žetona in brez ponovnega odpiranja brskalnika. Pri običajnem lokalnem odklepanju še vedno ne nastane strežniška prijava. Ta preizkus ni preizkus s pravim Google računom.
- Naslednje: preveriti Windows ponovitev, pripraviti zaprt potek distribucijskega paketa in samodejne posodobitve z dejanskim podpisnikom. Nato ločen mobilni predogled. Produkcije nisem spreminjal.

## 8. 12. 2026 – razvojni namestitveni program brez produkcijskih povezav

- Privzeti razvojni paket nima dovoljenega zunanjega naslova v omrežnih pravilih in Content Security Policy. Glavni proces ločeno zavrne Google callback na zunanjem naslovu, Gmail in Drive, če ni izrecno zgrajen z ločenim naslovom in javnim ključem. Lokalni povratni kanal in šifrirani predogled ostaneta za testiranje.
- Gmail preizkus zdaj ustvari svoj loopback integracijski paket, uporablja samo sintetične podatke in preveri, da testni strežnik ni prejel zahtev. Nameščeni preizkus preveri tudi izrecno blokado zunanje povezave; običajni razvojni paket ni paket za poslovno delo. Lokalni Electron je potrdil nič zahtev proti poslovnemu naslovu, simulirano pošiljanje PDF iz ločenega predogleda in ločeni pravi SDK PKCE skozi lokalni testni strežnik.
- Naslednje: preveriti Windows ponovitev, obdržati ločeno mobilno in namizno testno okolje ter šele po ustreznem podpisu in potrditvi omogočiti poslovni namestitveni program. Spletna produkcija ostaja nespremenjena.

## 8. 12. 2026 – prvi izolirani Android/iPhone predogled

- [Windows Electron 211](https://github.com/davidzagi-dr/vsena-1/actions/runs/48097476214) in [nameščena Windows nadgradnja 236](https://github.com/davidzagi-dr/vsena-1/actions/runs/48097476668) sta uspešna po blokadi dostopa razvojnih paketov do poslovnega Supabase.
- Prvi mobilni predogled zgradi iste obrazce iz `index.html`. Uporablja šifrirano lokalno shrambo, ne običajnega localStorage. Predpomnilnik hrani samo statične datoteke za ponovni zagon brez interneta. Aplikacija nima povezave do produkcije in ne vsebuje resničnih testnih računov.
- Emulirana zaslona Pixel 7 in iPhone 13 v Chromiumu sta uspešno odprla predogled brez interneta, dodala dejanski projekt in fotografijo prek izbirnika ter po ponovnem nalaganju preverila enako ime in bajte fotografije. Ni bilo nobene zunanje omrežne zahteve. To še ni fizični telefon ali iOS Safari.
- Generirana in pregledana sta oba izolirana projekta Capacitor; Android prepreči cleartext in samodejne varnostne kopije aplikacijskih podatkov. CI bo preveril WebKit in prevajanje Android APK ter iOS simulatorja brez objave. Še manjkajo kamere, nativno shranjevanje PDF, odobrena prijava, zanesljiva sinhronizacija in obvestila na napravah. Spletna produkcija ostaja nespremenjena.

## 8. 12. 2026 – ponovitev mobilnega CI s podprtimi okolji

- [Mobilni CI 1](https://github.com/davidzagi-dr/vsena-1/actions/runs/48111680253) se je ustavil pred brskalniškimi testi in gradnjo APK: nova slika Ubuntu ni podpirala pripete različice Playwrighta, ukaz sdkmanager pa ni bil na PATH. iOS prevajanje je bilo preklicano, ne potrjeno.
- Za Chromium/WebKit in Android je zdaj izrecno izbran Ubuntu 24.04. Android najprej uporabi že nameščena API 36 in Build Tools 36.0.0, sicer poišče ukaz v SDK mapi. iOS simulator se v celoti ponovi, brez računa Apple in brez objave.

## 8. 12. 2026 – povezava »Odgovori« znotraj oblikovanega sporočila

- V izoliranem Electronu je ponovljiv primer pokazal, da naslov v samem oblikovanem sporočilu ni odprl brskalnika. To je ločeno od gumba »Odgovori«, ki sestavi e-pošto v aplikaciji.
- Po popravku se javna povezava HTTPS odpre v privzetem brskalniku šele po uporabnikovem kliku ali tipkovnični potrditvi. Ogled sporočila in programski klik ne odpreta ničesar. Mail okvir ne more odpirati pojavnih oken ali izvajati skript; glavni proces zavrne datoteke, lokalne naslove, HTTP in druge sheme.
- Lokalni preizkus iz sintetičnega sporočila potrdil pravilen ciljni URL in ohranitev namiznega okna; brskalnik je bil prestrežen in ni obiskal dejanskega ponudnika. Dodan je še preizkus istega primera iz izoliranega paketa, ki ga namesti Windows NSIS. Zunanje pošiljanje ali poslovni računi niso bili uporabljeni.
- Naslednje: preveriti Windows nameščeni preizkus in ponovitev mobilnega CI. Produkcija je nespremenjena.

## 8. 12. 2026 – mobilni PDF brez povezave in preverjeni Windows mail

- [Nameščeni Windows preizkus 238](https://github.com/davidzagi-dr/vsena-1/actions/runs/48120410546) je potrdil, da klik in Enter na povezavi »Odgovori« v oblikovanem sintetičnem sporočilu odpreta pravilen naslov prek privzetega brskalnika, brez novega okna aplikacije. Brskalniški zagon je bil prestrežen, ne pravi obisk Primerjam.si.
- [Mobilni CI 3](https://github.com/davidzagi-dr/vsena-1/actions/runs/48120410435) je izdelal razvojni APK in uspešno opravil Chromium. WebKit je pri osvežitvi v vsiljenem načinu brez povezave vrnil notranjo napako. Novi preizkus za oba pogona dejansko ugasne testni spletni strežnik, zapre zavihek in znova zažene predogled iz predpomnilnika; HTTP predpomnilnik je izključen. iOS prevajanje še čaka na macOS izvajalnik.
- Predogled poleg fotografij zdaj v šifrirani shrambi ohrani PDF in običajne dokumentne priponke. Datoteke brez podprte vrste, prazne datoteke in priponke nad 20 MB se zavrnejo. Test preveri imena in vse bajte fotografije in PDF-ja tudi po ponovnem odprtju brez strežnika. To še ne preverja izvornega PDF pregledovalnika ali kamere fizičnega iPhona.
- Naslednje: preveriti nov WebKit CI in iOS prevajanje, nato namestiti sintetični paket v emulator za dejanski zagon WebViewa. Spletna in podatkovna produkcija ostajata nespremenjeni.

## 8. 12. 2026 – izvorni preizkus Android brez interneta

- Dodan je ločen CI preizkus za že zgrajeni sintetični APK. Na Android emulatorju namesti paket, izključi povezavo in zažene dejanski WebView, odklene lokalno shrambo ter vpiše projekt in stranko prek skupnega obrazca. Po prisilnem zaprtju preveri isti zapis brez omrežja in brez nešifriranega localStorage.
- Ta preizkus je v teku in ni fizični telefon. Razhroščevanje WebView je dovoljeno samo posebej označenemu testnemu paketu; končna različica ga ne sme podedovati. Noben poslovni račun, podatek ali produkcijska objava ni vključen.
- [Brskalniški preizkus 4](https://github.com/davidzagi-dr/vsena-1/actions/runs/48122628936/job/147677053809) je uspešen v obeh pogonih: Androidov Chromium in iPhone WebKit po ugasnjenem strežniku ohranita projekt ter točne bajte fotografije in PDF-ja. [Izvorni Android/WebView CI 5](https://github.com/davidzagi-dr/vsena-1/actions/runs/48122869214) še čaka na potrditev dejanskega zagona paketa.

## 8. 12. 2026 – ponoven zagon Android emulatorja

- [Android emulator CI 5](https://github.com/davidzagi-dr/vsena-1/actions/runs/48122869214/job/147679134804) je prekinil v preverjanju emulatorja/SDK, preden je zagnal APK. Gradnja APK, Chromium in WebKit so uspeli, iOS izvajalnik je bil znova preklican brez prevajanja.
- Novo preverjanje izpiše manjkajoči SDK, poišče tudi povezane poti, po potrebi namesti emulator in brez KVM preizkusi programski zagon z daljšim časom za inicializacijo. Brez produkcijske objave ali pravega Google računa.

## 8. 12. 2026 – mobilni izvoz PDF in zajem priloge

- Skupni obrazec računa in ponudbe je na ozkem zaslonu skrival polje Cena. Popravek ohrani urejanje in naslov stolpca. Produkcijska veja ostaja nedotaknjena.
- Mobilni predogled uporablja isti izris računa/ponudbe in lokalne PDF knjižnice. Brskalnik ponudi izrecen prenos; izvorni paket ponudi sistemsko deljenje šele po uporabnikovi izbiri. Začasna kopija je omejena na lastno mapo predpomnilnika; neuspešen poskus jo odstrani, stare kopije se počistijo po 24 urah ob naslednjem zagonu ali izvozu. Izvoz osnutka ga ne izda in ne pošlje po pošti.
- Lokalna testa skozi dejanski obrazec ob izklopljenem testnem strežniku vneseta ceno, ustvarita in preneseta veljaven PDF. Drugi preizkus vstavi sintetično sliko skozi vhod Fotografiraj in preveri njene bajte ob offline ponovnem zagonu. To ni preizkus fizične kamere. Za iOS je dodano pojasnilo dovoljenja za kamero in zahtevana oznaka zasebnosti za datotečni vtičnik. Pravo izvorno deljenje in kamera nista še potrjena.
- Naprej: ponoviti Chromium in WebKit CI ter gradnjo APK/SIM. Nadaljevati z namestitvijo v emulator, nato izolirana odobrena prijava, sinhronizacija in obvestila. Produkcija je nespremenjena.

## 8. 12. 2026 – offline ponudba v WebKitu in Androidova virtualna naprava

- Na različici 5131f06 sta gradnja APK in Windows namestitveni preizkus uspela. Mobilni preizkus 7 je ustavil WebKit pri pripravi PDF. Emulator ni našel datoteke kamen-offline.ini, iOS opravilo je bilo preklicano.
- Napako PDF smo ponovili v WebKitu 26.0. Predloga se je naložila, knjižnica html2canvas pa je čakala na dogodek v okvirju, v katerem je izvajanje skript prepovedano. Mobilni paket sedaj iz nadrejenega okna preverja pripravljenost kopije za izris in časovno omeji čakanje. Lokalni manifest je dovoljen v mobilnem predogledu.
- Lokalno je uspelo vseh pet mobilnih testov. Tako Chromium kot WebKit sta po ustavitvi testnega strežnika prenesla PDF ponudbe, pred tem pa sta po ponovnem odprtju potrdila bajte projektne fotografije in PDF priloge. Namizni nabor je imel 169 uspešnih testov in enega, ki potrebuje Windows.
- Android CI ustvarjalniku naprave in emulatorju nastavi isti imenik ter preveri registracijo naprave še pred zagonom. Preveriti rezultat novega Android WebView opravila in prevajanje iOS. Fizična naprava in pravi Google račun nista bila uporabljena.

## 8. 12. 2026 – izvoz več projektnih predlog na telefonu

- Mobilni gumb »Natisni izmere« v pregledu in urejevalniku uporabi skupno tiskovno predlogo izmer in isti lokalni izvoz PDF kot ponudbe. Pri prehodu med predlogami začne novo stran. V brskalniku je na voljo prenos, v mobilnem ovoju pa izrecna izbira deljenja pripravljene datoteke.
- Lokalna Chromium in WebKit sta po zaustavitvi testnega strežnika iz šifriranega projekta prenesla dve strani PDF za predlogi IMPALA in PRAZEN LIST. V izrisu obeh dokumentov so bili prebrani ime testne stranke, naslov predloge IMPALA, opis »Podest 120 x 80 cm« in znesek 125,00. To ne potrjuje deljenja na fizičnem telefonu.
- GitHubov brskalniški preizkus prejšnjega popravka je uspel v mobilnem postopku 8. Nadaljevati s preverjanjem emulatorja, iOS prevajanja in ločene mobilne prijave.

## 8. 12. 2026 – potrjen hladen Android zagon in preverjanje sistemskega deljenja

- Android WebView v [mobilnem preizkusu 8](https://github.com/davidzagi-dr/vsena-1/actions/runs/48138354301/job/147734172450) je po popravku emulatorja uspešno namestil APK, v načinu letala vnesel stranko in projekt, prisilno zaprl aplikacijo in po odklepu prebral shranjeni projekt. Uspešna sta tudi gradnja APK in brskalniški preizkus, opravilo iOS je čakalo na izvajalnik.
- Izolirani preizkus na emulatorju je razširjen s pripravo PDF iz shranjenih projektnih mer, odprtjem Androidovega sistemskega izbirnika za deljenje ter preverjanjem začetka in konca pripravljene datoteke. Izbirnik se zapre brez izbire prejemnika. Rezultat razširjenega testa preveriti pri naslednjem mobilnem postopku.
- Na različici 7da2800 so lokalno uspeli namizni preizkusi poslovnih obrazcev in PDF, Googlove prijave s simuliranim ponudnikom ter dveh ločenih profilov z nasprotnimi spremembami, prekinitvijo procesa in izrecno razrešitvijo konflikta. Povezani Supabase ima en poslovni projekt in nobene razvojne veje.

## 8. 12. 2026 – običajni zagon prenosljivega Windows predogleda

- Po namestitvi običajni dvojni klik aplikacije »kamenZAGI razvoj« odpre šifrirani lokalni predogled namesto zaslona Google prijave. Uporabnik izbere izmišljeno geslo z vsaj 12 znaki in lahko takoj preizkusi obrazce, tudi brez omrežja. Ne potrebuje ukaza ali poslovnih podatkov.
- Nameščeni preizkus se zažene brez posebnih parametrov: odklopi omrežje, odklene, vnese sintetični projekt, znova zažene in ga ponovno najde. Ločeni zaklenjeni test za Google in varnostni preizkus izoliranega paketa ostajata; običajni predogled ne naloži Google IPC ali simuliranega oblaka.
- Po uspešnem Windows CI se lahko posreduje razvojni EXE za pregled. Ne gre za podpisano poslovno izdajo. Na trenutno zadnjem mobilnem preizkusu 11 so uspeli Android APK, dejanski Android WebView z offline meritvami in sistemskim izbirnikom za PDF ter oba brskalniška pogona; iOS izvajalnik je bil znova preklican. Produkcija ni bila spremenjena.
- [Windows preizkus 242](https://github.com/davidzagi-dr/vsena-1/actions/runs/48145781948) je potrdil običajni zagon, vnos, ponovno odprtje in ohranitev testnega projekta brez omrežja. [Razvojni paket 1a368fc](https://github.com/davidzagi-dr/vsena-1/actions/runs/48145781812/artifacts/16207288346) istega commita je na voljo za prenos; uporabniku je bil posredovan zasebno kot nepodpisan predogled. Za poslovno izdajo še vedno manjkajo podpis, preizkus s pravim Google računom v izoliranem okolju in potrjena povrnitev po neuspešni samodejni posodobitvi.

## 8. 12. 2026 – mobilni SDK, odobritev in offline sinhronizacija

- Ločen mobilni integracijski izhod je mogoče zgraditi samo z izrecno določenim odobrenim testnim naslovom in javnim ključem. Poslovni Supabase, običajni privzeti način in nejasna konfiguracija so pri integracijski gradnji zavrnjeni. Namenoma se ne zamenja prenosljivi lokalni predogled.
- Dejanski Supabase SDK v lokalnem Chromium preizkusu zavrne neodobreni sintetični račun. Z odobrenima računoma dva ločena mobilna profila urejata isto zbirko, prvi brez interneta. Prvi hladni offline ponovni zagon odklene in ohrani fotografijo; po ponovni prijavi se oba nezavisna projekta združita. Drugi profil prejme enako ime in bajte fotografije, strežnik zabeleži samo eno naložitev. Žetoni niso zapisani v localStorage.
- To ni dejanska mobilna Google prijava in ni poslovna sinhronizacija. Naslednje: ponoviti mobilni CI, testirati prekrivajoče se spremembe ter pripraviti varen povratni kanal mobilnega Google OAuth v ločenem okolju. Produkcija je nespremenjena.
- [Mobilni CI 12](https://github.com/davidzagi-dr/vsena-1/actions/runs/48145781840) je potrdil Android APK, WebView in oba brskalniška pogona; iOS izvajalnik je bil znova preklican brez dnevnika prevajanja. iOS je zdaj samostojen namestitveni preizkus na macOS 15 z izpisom Xcode in simulator SDK, brez podpisovanja in objave. Prekinitev iOS izvajalnika ne bo več skrivala ločenega rezultata Androida.
- Dodan je preizkus prekrivajočih se sprememb na istem polju: strežnik ne prepiše druge naprave brez pregleda. Izrecna razrešitev ohrani oba projekta in eno priponko. Potrjeni so upravljanje dialoga s tipkovnico ter izračuni SDK; zadetek dotika pri pomaknjenem urejevalniku še preveriti v izvornih WebViewih.

## 8. 12. 2026 – dotik gumba Shrani in pregled konflikta na ozkem zaslonu

- Ponovljena napaka: vrstica gumbov v pregledu projekta je razširila mobilno stran onkraj zaslona (502 CSS px pri širini naprave 412 px). Gumb Shrani v pomaknjenem urejevalniku se je zato narisal zunaj vidnega območja in ni prejel dotika. V mobilnem paketu se projektni gumbi zdaj prelomijo v več vrstic, polja za datoteke pa se lahko skrčijo. Opozorila sinhronizacije se na telefonu pokažejo v vsebini namesto prek spodnjih gumbov; obvestilo brez interakcije ne prestreza dotika.
- Lokalni Chromium z emulacijo Pixel 7 in iPhone 13 preveri, da projekt s fotografijo ne širi strani. Dejanski emulirani dotik shrani spremembo na obeh profilih ter odpre pregled konflikta in izrecno potrdi rešitev; test ne vstavi klika skozi JavaScript in ne potrjuje razrešitve mimo varnostnega koraka. Android WebView CI ima tudi nov preizkus dotika gumba Shrani v pomaknjenem urejevalniku brez interneta; rezultat še ni potrjen.
- [Mobilni CI 13](https://github.com/davidzagi-dr/vsena-1/actions/runs/48158148282) in [nameščeni Windows CI 243](https://github.com/davidzagi-dr/vsena-1/actions/runs/48158148016) sta na 466ca39 uspešna. [Prvi samostojni iOS preizkus](https://github.com/davidzagi-dr/vsena-1/actions/runs/48158148303) je bil tudi na macOS 15 preklican pred izvedbo korakov; ni izpisa Xcode, zato prevajanja ali namestitve za iPhone ni mogoče potrditi.
- Naslednje: preveriti nov dotik v Android emulatorju in pripraviti povratni kanal mobilne Google prijave za natančno vezan testni naslov. Produkcijska koda in poslovni podatki ostajajo nespremenjeni.

## 8. 12. 2026 – Gmailovo polje Prejemnik in priprava mobilnega Google povratka

- [Windows Electron 219](https://github.com/davidzagi-dr/vsena-1/actions/runs/48168960625) ni prišel do preklica pošiljanja, napaka v diagnostiki pa je to sprva zakrila. Z nadzorovanim testom smo ponovili izgubo fokusa: če uporabnik takoj izbere Prejemnika, zakasnjen samodejni premik fokusa preskoči v telo sporočila. Popravek ohrani že izbrano polje; test še vedno preveri potrditev konkretnega testnega naslova, preklic brez pošiljanja ter ločeno oddajo s PDF. Ni bilo pošiljanja na dejanski Gmail.
- [Windows namestitev 244](https://github.com/davidzagi-dr/vsena-1/actions/runs/48168960810) in [Android WebView 14](https://github.com/davidzagi-dr/vsena-1/actions/runs/48168960900/job/147842895037) sta uspešna. Android emulator je po ponovnem zagonu brez omrežja s pravim dogodkom dotika shranil spremembo v pomaknjenem urejevalniku in odprl sistemski izbirnik za PDF. [Drugi samostojni iOS preizkus](https://github.com/davidzagi-dr/vsena-1/actions/runs/48168960988) je bil ponovno preklican pred izvedbo, zato ne potrjuje prevajanja ali namestitve.
- Pripravljen je mobilni preverjevalnik enkratnega povratka Google PKCE, brez vključenega gumba za pravo prijavo. Uporablja ločena izrecna naslova HTTPS, ujemanje naključnega identifikatorja poskusa, strogo preverjanje cilja, štiriminutni iztek ter samo eno izmenjavo kode; zavrne tuje naslove, nejasne ali ponovljene parametre in prejete žetone. Lokalni test z dejanskim Supabase SDK potrdi ujemanje kode z njegovim SHA-256 preverjevalnikom brez povezave z Googlom.
- Naprej: preveriti nov Windows Electron CI in povezati izvorni povratni kanal izključno z namenskim testnim gostiteljem in odobrenimi testnimi računi. Mobilna OAuth prijava, povezave operacijskega sistema in iPhone na fizični napravi niso potrjeni. Produkcija je nespremenjena.

## 8. 12. 2026 – ločene Android in iOS povratne povezave

- [Electron 220](https://github.com/davidzagi-dr/vsena-1/actions/runs/48179558092), [Windows namestitev 245](https://github.com/davidzagi-dr/vsena-1/actions/runs/48179558095), [razvojni testi 278](https://github.com/davidzagi-dr/vsena-1/actions/runs/48179558048) in [mobilni CI 15](https://github.com/davidzagi-dr/vsena-1/actions/runs/48179558087) so na 904f95b uspešni. Popravek ohranitve fokusa prejemnika je s tem potrjen tudi v Windows CI. [iOS 3](https://github.com/davidzagi-dr/vsena-1/actions/runs/48179558126) se je znova končal brez začetih korakov, zato izvorna gradnja ni potrjena.
- Orodje `mobile/staging-link-plan.mjs` za izrecno odobreno testno poddomeno izdela Androidov filter, Android assetlinks, Apple AASA, pravico Associated Domains in statični rezervni prikaz. Uporablja ločen identifikator paketa in javne podatke o podpisu; zavrne poslovni Supabase, neustrezne naslove ali podpise in ne prepiše obstoječega izpisa. Ničesar ne objavi.
- Adapter `mobile/native-google-flow.mjs` priklopi poslušalec pred sistemskim brskalnikom, sprejme zgolj en veljaven povratek in počaka na izmenjavo kode s strežniško odobritvijo. Sintetični preizkusi potrdijo odstranitev poslušalca, preklic pred odpiranjem in zavrnitev neodobrenega uporabnika. Ni bilo prijave v Google ali spremembe poslovnega okolja.
- Naprej: izdelati izključno integracijski izvorni paket in vezati adapter na odobrene vtičnike ter skupni prijavni zaslon; natančen povratek nato preveriti na podpisani testni različici in namenskem HTTPS gostitelju. Privzeti testni paket ostaja brez mobilne Google prijave.

## 9. 12. 2026 – prva potrjena gradnja za iPhone simulator

- [iOS 4](https://github.com/davidzagi-dr/vsena-1/actions/runs/48190033932) je na macOS 15 prvič uspešno prevedel nepodpisano aplikacijo za iPhone simulator. [Mobilni CI 16](https://github.com/davidzagi-dr/vsena-1/actions/runs/48190033895) je potrdil Android, emulatorski WebView in oba mobilna brskalnika. iOS prevajanje še ne potrjuje zagona, fizičnega telefona ali možnosti namestitve za uporabnika.
- Dodan je namestitveni preizkus izvorne iOS aplikacije. Samo v nepodpisano kopijo na macOS CI vstavi sintetični preizkus, zažene aplikacijo v iPhone simulatorju, odklene lokalni sef, vnese projekt in fotografijo, zaključi proces, nato po ponovnem zagonu preveri projekt, natančne bajte fotografije in pripravo PDF iz mer. Ne uporabi fizične kamere, ne odpre dejanskega prejemnika in ne naloži ničesar v oblak. Običajni razvojni in poslovni paketi ne vsebujejo preizkusa.
- Lokalna testa potrdita izbiro najnovejšega razpoložljivega simulatorja in zavrnitev zagona zunaj izoliranega macOS CI. Rezultat integriranega simulatorja še čaka. Nato preveriti morebitne omejitve varne shrambe v izvornem WebKitu in nadaljevati z izvorno, testno Google prijavo. Ni bilo objave ali sprememb v poslovnem okolju.
- [iOS 5](https://github.com/davidzagi-dr/vsena-1/actions/runs/48198454866) se je ustavil pred prevajanjem: test je štel tudi zaključke `</head>` v vdelanih tiskovnih predlogah. Vstavljanje zdaj uporablja izključno dejanski konec glavnega dokumenta, preveri lokalne omejitve paketa in zavrne ponovitev. Trije lokalni testi so uspešni, dodaten preizkus dejansko zgrajenega mobilnega HTML pa potrdi, da se spremeni samo konec zunanjega dokumenta. Izvorni namestitveni preizkus po popravku še čaka.
- Izvorni adapter za Capacitor poveže mobilni povratek s skupnim Supabase preverjanjem. Upošteva izrecen seznam testnih naslovov, preveri uporabnika prek strežnika in pred odprtjem projekta zahteva zapis odobritve v `app_users`. Privzeti brskalniški paket, manjkajoč izvorni vtičnik ali poslovni Supabase ne vključijo te poti. Preizkusi uporabljajo sintetične vtičnike in račune. Povezava gumba v posebnem podpisanem paketu ostaja naslednja naloga.

## 9. 12. 2026 – iPhone je v simulatorju obnovil projekt, fotografijo in PDF

- [iOS 6](https://github.com/davidzagi-dr/vsena-1/actions/runs/48207799312/job/147975986973) je uspešno namestil izvorno aplikacijo v iPhone simulator, odklenil lokalno shrambo, vnesel projekt in sliko, končal proces ter po ponovnem zagonu obnovil projekt in preveril natančne bajte fotografije. Iz shranjenih mer je pripravil PDF brez povezave z oblakom. Ponovitev [iOS 7](https://github.com/davidzagi-dr/vsena-1/actions/runs/48207944024) je prav tako uspela. To ni namestljiv paket za fizični iPhone in ni preizkus pravega Google računa.
- [Mobilni CI 19](https://github.com/davidzagi-dr/vsena-1/actions/runs/48207943930) je uspešno zaključil brskalniške teste, Android gradnja pa se je ustavila pri omejitvi prenosov Maven Central (HTTP 429); predhodni [mobilni CI 18](https://github.com/davidzagi-dr/vsena-1/actions/runs/48207799311) je vključno z emulatorjem uspel. Android CI sedaj uporabi predpomnilnik iz obstoječega Setup Java in omeji Gradle na dva delavca; samo za potrjeno omejitev Maven Central po 60 sekundah enkrat ponovi. Pri drugih napakah ni ponovitve in sestava ob ponovnem neuspehu ostane neuspešna. Pet sintetičnih scenarijev ponovitve je uspešnih; naslednji CI bo preveril dejansko gradnjo.
- Windows namestitev in Electron 221 na 952f25e sta uspešna. Naprej: vključiti mobilni Google gumb izključno v izvorni testni paket z namenskim HTTPS gostiteljem ter nadaljevati preverjanje uporabniških obrazcev. Poslovna različica je nespremenjena.

## 9. 12. 2026 – ločen mobilni izhod s testnim Google gumbom

- [Mobilni CI 20](https://github.com/davidzagi-dr/vsena-1/actions/runs/48215957597) je uspešno zaključil brskalniške teste, Android gradnjo in preizkus na emulatorju po spremembi predpomnilnika za Maven.
- Novi opt-in izhod `www-native-google` pripravi skupni prijavni zaslon za namenski izvorni testni paket. Brez izrecnega HTTPS testnega okolja in seznama testnih e-poštnih naslovov gradnja ni dovoljena. V običajnem brskalniku in brez obeh vtičnikov se preizkus zapre brez omrežnih zahtev za prijavo. Na izvorni napravi testni gumb uporabi sistemski brskalnik, enkratni povratek in strežniško odobritev; omogočen je preklic. Navadna Windows in mobilna paketa ne vključita novega gumba.
- Dodan je test gradnje in omejitev. Po uspešnem CI je naslednji korak namestitev izvornih vtičnikov in priprava ločenega, podpisanega testnega paketa z natančno vezavo povratne povezave. Dejanska Google prijava in fizična naprava še nista potrjeni. Produkcija je nespremenjena.

## 9. 12. 2026 – ločena izvorna Android in iOS projekta za testno prijavo

- [Mobilni CI 21](https://github.com/davidzagi-dr/vsena-1/actions/runs/48223502836) in [Windows Electron 222](https://github.com/davidzagi-dr/vsena-1/actions/runs/48223502875) sta uspešna. [iOS 9](https://github.com/davidzagi-dr/vsena-1/actions/runs/48223502855) je bil preklican brez začetih korakov; to ne razveljavi prejšnjih uspešnih namestitev in offline obnov.
- Orodje iz preverjenih, ločenih mobilnih datotek pripravi nov izvorni projekt z drugim identifikatorjem in zaklenjenima vtičnikoma Capacitor App ter Browser. Varnostne nastavitve prepovedujejo oddaljeno razhroščevanje in dostop prek nezaščitenega HTTP. Androidov testni projekt ima le točno HTTPS povratno pot za Google; iOS ima namensko pravico Associated Domains, oznako zasebnosti in besedilo dovoljenja za kamero.
- Lokalno je `npm ci` v ločeni mapi in dejanski `cap add` za oba sistema uspešno registriral vse štiri vtičnike; preverjena sta Androidov manifest in iOS Xcode konfiguracija, vključno s ponovnim zagonom priprave. Ni bilo prijave, oddaljenih zahtev do testnih gostiteljev, podpisa ali objave.
- Naprej: prevesti ločeni izvorni testni sestavi in dokončati preizkus prave prijave šele z namenskim gostiteljem, podpisoma in odobrenimi testnimi računi. Produkcija je nespremenjena.

## 9. 12. 2026 – ločeno prevajanje mobilnega testnega paketa

- [Mobilni CI 22](https://github.com/davidzagi-dr/vsena-1/actions/runs/48230453243) je uspešno pripravil oba izvorna testna projekta, potrdil Android emulator in oba brskalnika. Tudi [iOS 10](https://github.com/davidzagi-dr/vsena-1/actions/runs/48230453245) je ponovil namestitev in offline obnovo običajnega predogleda v iPhone simulatorju.
- Poseben CI zdaj prevaja prav ločeni projekt s testnim Google gumbom: Android kot nepodpisani APK za izdajo, iOS kot nepodpisano simulatorjsko aplikacijo. Preveri identiteto obeh dejansko zgrajenih paketov, onemogočeno oddaljeno razhroščevanje in iOS oznako zasebnosti. CI ne objavlja artefaktov, ne vsebuje pravih uporabniških naslovov, ne zažene prijave in ne spreminja poslovnega okolja.
- Naprej: pregledati dejanska rezultata obeh novih gradbenih opravil. Za preizkus pravega Google povratka so še potrebni podpisana testna paketa, namenski HTTPS gostitelj, ločen Supabase in odobreni testni računi.
- Lokalno: uspešnih 13 usmerjenih testov, preverjena struktura YAML in sintaksa Bash, oba izvorna projekta ponovno ustvarjena iz nič. Izvorno prevajanje čaka na Android SDK in Xcode na CI.
- Enotski testi Windows: 169 uspešnih, en preizkus za Windows je na Linuxu preskočen. [Ločeni mobilni CI](https://github.com/davidzagi-dr/vsena-1/actions/runs/48238748310) je v teku.

## 9. 12. 2026 – varnejši paket za testni telefon

Prebrani so rezultati 48238748310. Oba ločena paketa za Google sta se prevedla. Običajni Android in iOS predogled sta uspela tudi v emulatorju oziroma simulatorju. Za pravo prijavo še manjka ločeno gostovano testno okolje.

V običajnem in integracijskem paketu sta posodobljena Capacitor 8.4.3 (GHSA-rvm3-566m-v7fv) in gradbena odvisnost tar 8.1.5. Po spremembi sta oba npm audit vrnila nič znanih ranljivosti. Lokalno je uspelo 25 mobilnih testov ter priprava Android in iOS projekta.

CI pripravi posebej podpisan testni Android APK z izključeno možnostjo oddaljenega razhroščevanja. Preveri podpis in konfiguracijo v dejansko sestavljenem APK ter zažene njegovo dejavnost na emulatorju. Podpisni ključ trenutnega CI zagona je začasen. Namestitev druge gradnje čez isto aplikacijo na telefonu zahteva isti podpis. Preizkus z razhroščevalnim APK je namenjen le emulatorju.

Namestitveni program Windows iz preverjene gradnje 48223502898 ima SHA-256 245be76dd7547fd9475601505d330b66e94630202b272cc984642694693516d7. Paket je nepodpisan in uporablja lokalni šifrirani testni profil.

## 9. 12. 2026 – priprava za fizični iPhone in TestFlight

Pred dodajanjem simulatorjskih testnih datotek CI posebej zgradi Release arhiv za cilj iphoneos. Preveri arm64, identifikator lokalnega predogleda in vključeno oznako zasebnosti. Arhiv je brez podpisa. Navodila za Windows, APK, podpis v Xcode, interno skupino TestFlight in varen prehod na poslovne podatke so v docs/testne-namestitve.md. Podpisana gradnja za fizični iPhone zahteva lastnikovo ekipo Apple Developer.

## 9. 12. 2026 – preverjanje UPN iz izvoženega mobilnega računa

Mobilni preizkus na izmišljenem izdanem računu iz dveh polic po 50 EUR, 10 % popusta in 22 % DDV prebere QR iz izrisane strani dejansko prenesenega PDF. Preveri 109,80 EUR in sklic SI00004-26. Lokalno je uspelo vseh 30 mobilnih preizkusov s Chromiumom. GitHub posebej preverja tudi WebKit. Pravila izdajanja in številčenja ostajajo obstoječa.

Obe ločeni mobilni sestavi na popravljenem Capacitorju sta se uspešno prevedli v postopku 48240338760. Prvi arhiv za fizični iPhone se je zgradil, preverjanje pa je zaznalo napačen vrstni red argumentov orodja lipo. Popravljena kontrola pregleda arhitekturo pred simulatorjskim preizkusom. Windows namestitveni preizkus po nadgradnji dodatno preverja, da bližnjica na namizju kaže na dejansko nameščeni EXE.

Androidova prva telefonska Release gradnja je uspela, podpis pa je pričakoval debug.keystore na napačni sistemski poti. Telefonski paket sedaj dobi lasten začasni preskusni ključ v imeniku izvajalnika. Po preverbi se ključ odstrani. Izolirani emulator preide na svoj ločeno podpisani razhroščevalni paket šele po zagonu praznega telefonskega predogleda.

## 9. 12. 2026 – končni izris UPN in ponovna namestitev iste različice

Branje notranje JPEG slike iz WebKitovega PDF je bilo na CI nezanesljivo. Preizkus zdaj rasterizira celotno končno stran A4 s Popplerjem pri 150 dpi ter iz nje prebere QR. Vseh 30 lokalnih mobilnih testov s Chromiumom in WebKitom je uspelo. Primerjava s preneseno vejo main je na štirih sintetičnih tiskovnih dokumentih dala enake izrisane slikovne pike (račun, obrnjena obveznost, ponudba, mere). To je primerjava skupne tiskovne predloge v istem pogonu, ne vseh gonilnikov tiskalnikov.

Dodana je ponovna namestitev istega Windows EXE po že uspešni nadgradnji. Test ponovno odklene isti šifrirani profil ter preveri stranko, projekt in bajte fotografije. Lokalno je uspelo 169 namiznih testov, 12 testov strežniške logike ter ločeni Electron preizkusi poslovnih obrazcev, Gmaila in dveh naprav. Zadnji poslovni Drive status je pri branju pokazal uspeh 9. 12. ob 02:00:10 po slovenskem času brez prijavljene napake. Kopiranje ali obnova poslovnih podatkov med preverjanjem nista bila sprožena.

## 9. 12. 2026 – preverjanje po popoldanskem prevzemu

Na d18a23f so uspeli Windows ponovna namestitev in nadgradnja, arhiv arm64 ter iPhone simulator, prevajanje obeh Google integracij in Android emulator. Pri mobilnem CI 48241345379 pa je padel WebKit. Bralnik iz PDF testnega računa na izvajalniku Ubuntu ni prebral UPN. Skupni generator PDF zdaj poleg izrisa dokumenta vstavi neposreden brezizgubni izris QR s štirimi moduli belega roba na mestu iz tiskovne predloge. Test še naprej bere vrednost in referenco iz celotne končne strani pri 150 dpi. Diskont, DDV in številka računa ostanejo podatki iz obstoječega obrazca.

## 9. 12. 2026 – podpis za ponavljajoče se namestitve testnega Androida

Mobilni CI dodeli APK zaporedno številko gradnje. Dodano je ločeno izbirno podpisno opravilo po preverbi WebKita in Android emulatorja. Zasebni ključ prejme iz zaščitenega GitHub okolja, preveri javni prstni odtis pred podpisom in po njem ter objavi ločen artefakt kamenzagi-android-test-upgrade. Za prvo uporabo skrbnik nastavi svoj namenski testni ključ po docs/testne-namestitve.md. Dosedanjih začasnih ključev ni mogoče obnoviti. Trajna podpisa dveh izdanih različic bosta preverljiva po nastavitvi istega ključa.

## 11. 12. 2026 – sledljivost namestitvenih paketov

- Mobilni CI [29](https://github.com/davidzagi-dr/vsena-1/actions/runs/48765102283) na cd83821556186251fd74fb8806c549bfefdf63c3 je uspešen; telefonski APK ima kontrolno vsoto SHA-256 in izvorni SHA, ki ju preveri emulator pred namestitvijo. Artefakt je na voljo do 25. 12. 2026 ob 11:38 po slovenskem času. Podpis je začasen; fizični telefon ni preizkušen.
- Windows namestitveni CI na 90bfb6d2728e64409ebedc98cf87158835af50c2 po uspešnih nameščenih testih izračuna SHA-256 EXE in zapiše izvorni SHA v artefakt. Rezultat novega CI še ni potrjen. Produkcija ni spremenjena.

## 16. 12. 2026 – regresijski preizkus mobilne Google prijave

Commit 4273bb1972f0fd7dcb56e61cc00ba590f79921e0 dodaja sintetični preizkus neuspešnega odpiranja sistemskega brskalnika, odstranitve poslušalca, ponovnega poskusa in enkratne izmenjave kode. Rezultat CI še ni potrjen. Produkcija ni spremenjena; prava Google prijava ni bila izvedena.

## 16. 12. 2026 – mobilni meni, kartice in paketa iOS

V CI 49874829467 je test pričakoval notranjo angleško izjemo. Zdaj preveri dejanski poskus odpiranja, varno slovensko napako, odstranitev poslušalca in uspešno ponovitev. Lokalno 31/31 vključno s Chromiumom v dveh velikostih, izolirano sinhronizacijo in branjem PDF. Spodnji meni odpre štiri glavne možnosti. Kartice ločijo aktivne in zaključene projekte. Podrobnosti povežejo telefon, pot do objekta in pripadajoče dokumente. iOS CI pred instrumentacijo pripravi čista simulator in arhiv arm64 ter ju objavi s SHA po uspešnem testu. Podpis in TestFlight ostajata odprta.

## 16. 12. 2026 – lokalni uvod kamenZAGI

Uporabljen je obstoječi 1,6-sekundni GIF Kamnosekov udarec z logotipom kamenZAGI. Sledi 1,5 sekunde napisa na črni podlagi. Uvod deluje v skupni gradnji Windows in mobilnih odjemalcev brez mreže. Preskok ob kliku ali tipkanju, izpust ob nastavitvi zmanjšanega gibanja, samodejen umik ob napaki. Prijava se pripravlja sočasno. Lokalno 31 mobilnih testov v Chromiumu s preverjanjem dekodiranja in preskoka, 169 namiznih uspešnih, en preizkus podpisa samo za Windows izpuščen, 12 strežniških uspešnih.

## 16. 12. 2026 – hramba in ponovitev čiščenja

14/14 lokalnih strežniških testov. Funkcija backup v izoliranem preizkusu premakne 31 dni star nadomeščeni zapis in opuščeno priponko v simuliran koš, pusti 29 dni stara zapisa ter po napaki HTTP 503 nadaljuje ob naslednji kopiji. Preveri tudi napačno uvrščen aktivni PDF. Odstranitev kazalca je omejena na ustrezni ID in pretekli rok. Brez namestitve ali pisanja v poslovni Drive. Ločeno ostaja upravljanje pripetih revizij datotek.

## 16. 12. 2026 – preverjanje objavljenih povezav za mobilno prijavo

Dodana skripta za primerjavo javnih datotek na auth-test s pričakovanim podpisom, aplikacijo, potjo in zaščito povratne strani. Lokalna simulacija 2/2. Navodila v docs/google-isolated-check.md. Trenutno je dostopen samo poslovni Supabase. Prijava s pravima testnima računoma čaka na ločeno okolje. Drive CI 49876686292 uspešen v začasnem PostgreSQL in s simuliranimi Googlovimi odgovori.

## 16. 12. 2026 – dve povezavi Gmail

Izveden preizkus pravega strežniškega obdelovalca s simuliranimi odgovori. Ločeni identiteti ohranita lastni šifrirani poverilnici, tudi če ob ponovni potrditvi ni novega osvežitvenega žetona. Po HTTP 401 se obnovi samo seja prizadetega uporabnika. Lokalno 15/15 strežniških in 2/2 preizkusa domene. CI vključuje tudi skripto za preverjanje povezav. V Chromiumu pregled vseh glavnih zavihkov pri širinah 320, 375, 430 in 768 px brez vodoravnega preseganja celotne strani.

## 16. 12. 2026 – ponovljiv pregled mobilnih strani in tiskanja

Ukaz `node --test scripts/mobilni-pregled.test.cjs` odpre izključno lokalne datoteke. Preveri zmanjšano gibanje, tipko Enter na kartici, naslov in telefon brez dejanskega klica, odpiranje ponudbe in povezanega računa ter vse glavne zavihke pri štirih širinah. Lokalno uspešen. Ločen CI brez izdelave namestitvenih paketov. Ponovljena primerjava štirih sintetičnih izpisov z main cc479eb pri 150 dpi uspešna, vključno z branjem 109,80 EUR in SI00004-26 s strani PDF.

## 16. 12. 2026 – preverjanje izvora in paketov pred namestitvijo

Dodana skripta scripts/preveri-paket.py in slovenska navodila za simulator. Lokalno preverjeni Windows 17035528082, Android 17034818948 in prva gradnja iOS 17036468833. Napačen SHA in napačna kontrolna vsota sta zavrnjena. Uvodni napis je bil v Chromiumu prikazan 1499 ms. CI 49877890469 je potrdil širine in povezave. Zadnji iOS za f16556a čaka na macOS.

## PREDAJA WORK – SAMODEJNI RAZVOJ

16. 12. 2026. Zadnji commit pred zapisom predaje je [5240a0a](https://github.com/davidzagi-dr/vsena-1/commit/5240a0ad82d78c4b7ed6c229d8b4d3a79f532719). Za nadaljevanje preberi trenutni vrh windows-development. [Vse spremembe od 0c2aa24](https://github.com/davidzagi-dr/vsena-1/compare/0c2aa243ce173604509b5a1723e66ef2ead59020...5240a0ad82d78c4b7ed6c229d8b4d3a79f532719).

### Dokončano in preverjeno

- [Mobilna navigacija in kartice](https://github.com/davidzagi-dr/vsena-1/commit/0844819ed1ed2b284e6cbe0623e80f4a7c4556de). Domov, Projekti, Koledar, Več, aktivni in zaključeni projekti, klic, pot, povezane ponudbe in računi. Preverjanje telefonskega naslova in cilja poti v brskalniku. Dejanski klic in navigacija na telefonu ostajata za terenski preizkus. [Preverjanje zavihkov pri širinah 320, 375, 430, 768 px](https://github.com/davidzagi-dr/vsena-1/actions/runs/49877890469) uspešno. Napaka testa 49874829467 odpravljena s preverjanjem varnega slovenskega sporočila, ponovitve in sprostitve poslušalca.
- [Lokalni uvod](https://github.com/davidzagi-dr/vsena-1/commit/f16556adbd09d3abec40ce5a5390cb2ad43d2f08) iz lastnikove datoteke GIF je vključen v namizni in mobilni paket. Preverjeni preskok, zmanjšano gibanje in trajanje napisa. Izvorni posnetek je 348 × 264, 16 sličic. Za natančnejši udarec in višjo ločljivost je smiseln boljši izvorni posnetek.
- [Windows NSIS](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391285) 170/170, bližnjica, nadgradnja 0.0.0 → 0.1.0, ponovna namestitev 0.1.0, ohranjen šifriran projekt in priponka. [Electron](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391370) poslovni obrazci, lokalni OAuth, simuliran Gmail, PDF, preklic in dva profila uspešno. [Ločeni testi in SQL številčenja](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391325) uspešni. Linux lokalno 169 in en izpuščen Windows test.
- [Mobilni CI](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391306) 31/31 Chromium in WebKit. Emulator je namestil ter zagnal telefonski APK. Ločeni instrumentirani WebView je preveril prisilno zaprtje, ureditev z dotikom in sistemsko deljenje PDF brez prejemnika. Lokalno štirje profili v Chromiumu na istem simuliranem strežniku so po konfliktu videli potrjeno spremembo in fotografijo. Štirje sintetični izpisi pri 150 dpi enaki main cc479eb, UPN iz PDF 109,80 EUR in SI00004-26.
- [Izolirana prevoda Google Android in iOS](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391284) uspešna. [Drive, Gmail in obnovitev PostgreSQL](https://github.com/davidzagi-dr/vsena-1/actions/runs/49877259892) uspešno. Lokalno 15 strežniških in 2 simulaciji HTTPS. Preverjeni dve šifrirani povezavi Gmail, manjkajoč nov refresh token, 401, odbita neodobrena prijava, 29/31 dni hrambe, napaka 503, ponovitev in zaščita aktivnega PDF. Brez pisanja v poslovno okolje ali pošiljanja pošte.

### Datoteke

- mobile/mobile-preview.js, mobile/mobile.css, mobile/mobile-preview.test.cjs, mobile/native-google-flow.test.mjs, windows/uvod.gif, windows/prepare-business-preview.cjs
- supabase/functions/drive-backup/backup.ts, supabase/tests/drive-backup-files.test.mjs, supabase/tests/google-edge-isolation.test.mjs
- scripts/preveri-google-povratek.mjs, scripts/preveri-google-povratek.test.mjs, scripts/mobilni-pregled.test.cjs, scripts/preveri-paket.py
- .github/workflows/ios-preview.yml, .github/workflows/mobile-layout.yml, .github/workflows/drive-recovery-regression.yml, docs/google-isolated-check.md, docs/testne-namestitve.md, RAZVOJ.md

### Preverjeni paketi

Izvor odjemalcev je f16556adbd09d3abec40ce5a5390cb2ad43d2f08. Poznejše spremembe zadevajo strežnik, teste, orodja in navodila. Spodaj so SHA-256 notranjih datotek in poteki po slovenskem času.

- [Windows EXE](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391285/artifacts/17035528082) do 30. 12. 2026 ob 19.52, nepodpisan. `ca213672bb4c13c9389c5e67816a4745c46339f75821cf070c53191ed1fa1609`
- [Android APK](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391306/artifacts/17034818948) do 30. 12. 2026 ob 19.51, začasni podpis. `1f727b4339c1afdf2232aecae6f77c5d3e8b537f0576adf425867b82d0dfccdc`
- [iOS simulator in nepodpisani arhiv arm64](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391296/artifacts/17037413793) do 30. 12. 2026 ob 20.11. [Drugi poskus CI](https://github.com/davidzagi-dr/vsena-1/actions/runs/49876391296/attempts/2) uspešen po preklicu v vrsti. Starejša različica 4273bb1 je odpovedala pri simctl launch. Zadnja je obnovila projekt in fotografijo ter izdelala PDF. Čista paketa sta brez simulatorjske skripte. Preverjeni izvor, platformi in SHA-256. Simulator `b1670df46fceabc1524717bd8b15c50283038bd16cbb94772b9653ee0dadece7`. Arhiv arm64 `ec8f2cff48eaaa31c3ec2c3db7b59d18f9ca9792ec1be6498e907d568354bca3`.

### Odprto, omejitve in naslednji koraki

1. Običajna namestitev je še vedno lokalni preizkus. Pravi Gmail je v njej omejen. Na voljo je samo poslovni Supabase. Lastnik naj zagotovi ločen brezplačen projekt ali odobri konkreten strošek, namenski testni Google OAuth, dve testni identiteti, domeno auth-test in ustrezne podpise. Poverilnice vnese pri ponudniku. Upoštevaj docs/google-isolated-check.md. Prvi korak je preverjanje obstoja ločenega Supabase in nastavitev testnega izvora. Po objavi testnih povezav poženi node scripts/preveri-google-povratek.mjs, potem preveri pravo prijavo obeh računov, zavrnitev tretjega, obnovo seje, ločevanje Gmaila in skupni projekt. Brez pisanja v poslovni projekt.
2. Do ureditve dostopov dodaj test prekinjenega prenosa fotografije na štirih ločenih odjemalcih z lokalnim strežnikom. Začni z mobile/mobile-integration.test.cjs in windows/isolated-google-smoke.cjs. Preveri izbris na drugi napravi, ponovitev po zagonu in eno samo kopijo datoteke. Ostajajo sistemska obvestila pri zaprti aplikaciji, uskladitev nastavitev, terenska tipkovnica, kamera, lokacija, vse podrobnosti obrazcev in fizični preizkus vseh novih gradenj.
3. V izoliranem Drive preveri nočni zagon ob 2.00 Europe/Ljubljana, obnovo v prazno okolje ter posebej potek aplikacijsko pripetih revizij. Trenutni test čiščenja pokriva stare nadomeščene datoteke in opuščene objekte. Preteklih poslovnih kopij ne spreminjaj.
4. Lastnik uredi Apple Developer in App Store Connect, trajni testni podpis Android in Windows podpis ter zaupanja vreden vir posodobitev. Postopek v docs/testne-namestitve.md. Dopolni dejanski samodejni prenos, preverjanje podpisa in obnovo po prekinitvi na fizičnem Windows. Brez objave v produkcijo do izrecne potrditve. Pred prehodom preveri obnovo, zaustavi širjenje ob napaki in ohrani čakajoče lokalne spremembe.


## 17. 12. 2026 – izgubljena potrditev prenosa fotografije

Commit d443635b4fa36516b3907fa5a0809b174e467e34 razširi izolirani mobilni integracijski test: lokalni strežnik shrani fotografijo, nato prekine odgovor; profil se ponovno odpre in preveri eno samo kopijo, drugi profil pa preveri bajte. Test še ni izveden oziroma potrjen v CI. Štirje odjemalci in izbris na drugi napravi ostajajo odprti. Brez posega v produkcijo ali nove namestitvene gradnje.


## 17. 12. 2026 – popravek simulacije ponovnega prenosa

CI 49933052069: 30/31, Android gradnja in WebView uspešna; browser test odpove zaradi dveh zahtev za že shranjeni ključ. Commit 01e6a6ec242da70eb170c09954de5cf4a208f0bf popravi lokalni testni strežnik: ponovitev z enakimi bajti in metapodatki vrne 409 Duplicate brez prepisa, drugačna vsebina ostane napaka. Preverjanje ene kopije in prenosa na drugi profil ostane obvezno. To je popravek simulacije, ne dokaz popravka aplikacije; novi CI še ni potrjen. Brez posega v produkcijo.

## 17. 12. 2026 – štirje izolirani mobilni profili

CI 50002113762, 50002113623 in 50002113736 na 01e6a6ec so uspešni. Commit de6e30e54202d975c19fdb02ee08d782b2134587 razširi preizkus izgubljene potrditve prenosa na štiri neodvisne profile Chromium z dvema sintetičnima identitetama. Dodatna profila preverita eno priponko in identične bajte; strežnik mora ohraniti eno kopijo. Novi CI še ni potrjen; izbris na drugi napravi ostaja odprt. Brez fizičnih naprav ali posega v produkcijo.


## 18. 12. 2026 – izbris fotografije med mobilnimi profili

Commit 91d701960e66840f3af4e25abea4e86d7d75c2a1 razširi lokalni simulirani strežnik z evidenco izbrisov, odzivom 23505 za dvojnik in filtriranjem po projektu. Drugi odobreni profil izbriše fotografijo, dva dodatna profila po ponovnem odprtju preverita prazen katalog, originalni bajti pa ostanejo v simulirani shrambi. Test še ni potrjen; brez fizičnih naprav ali posega v produkcijo. Windows installer workflow na predhodnem 10424a7 pregledan, brez push CI; nadgradnja in ponovna namestitev sta definirani, ne na novo izvedeni. Brez nove namenske gradnje paketov.


## 19. 12. 2026 – stabilizacija testa uvoda

Na 93822d0 je mobilni CI 50316985048 neuspešen, iOS simulator 50316985151 in Google staging compile 50316985061 uspešna. Commit eea0788f8d062622fb2c21dfe5dcc7a570f93c97 prestavi preverjanje preskoka pred čakanje na offline pripravljenost in zamrzne čas strani pred navigacijo; po preskoku čas ponovno teče. Spremenjen je samo test, ne trajanje uvoda. Novi CI še ni potrjen. Windows installer workflow pregledan na 93822d0; push ni sprožil Windows gradnje, ker je sprememba omejena na mobilni test. Brez novih paketov, fizičnih preizkusov ali posega v produkcijo.


## 19. 12. 2026 – varna priprava posodobitev in obvestila v sistemski vrstici

- Na windows-development je dodan dejanski potek preverjanja in prenosa: podpis Ed25519, dovoljen HTTPS vir in razvojni kanal, različica/arhitektura, velikost in SHA-256, Windows Authenticode s pripetim prstnim odtisom založnika, nato ponovno preverjanje prenesene datoteke. Napačen ali nepopoln paket se odstrani. Sočasna preverjanja uporabljajo isti prenos, že pripravljeni paket se ne podvaja, zapiranje prekliče tekočo omrežno zahtevo in odstrani začasno datoteko.
- Običajni paket ne vsebuje konfiguracije vira posodobitev in ne izvaja teh zahtev. Za namenski izolirani Windows paket lahko skrbnik ob gradnji nastavi KAMENZAGI_DESKTOP_UPDATE_CONFIG kot JSON s točno tremi polji: origin (izrecni HTTPS distribucijski vir), publicKeys (identifikatorji in javni Ed25519 PEM ključi), publisherPins (seznam SHA-256 odtisov certifikatov). Zasebnih ključev ne vpisovati v konfiguracijo. Orodje prepare-business-preview odstrani staro konfiguracijo, privzeta gradnja ostane brez nje. V tako konfiguriranem nameščenem paketu je prvi pregled po 30 sekundah, nato vsakih 6 ur, na voljo je tudi ročni pregled v sistemski vrstici. To še NI samodejna namestitev: preverjeni EXE se ne zažene, dokler ni posebej končan preizkus namestitvenega koordinatorja s podpisanim paketom, zaključkom procesa in obnovo na Windows.
- Za povezani nameščeni razvojni program je dodana ikona sistemske vrstice: Odpri kamenZAGI, Skrij v sistemsko vrstico (obvestila ostanejo aktivna), Zapri program. Skrivanje je izrecno dejanje uporabnika; skrita seja ostane živa, časovniki ne mirujejo, klik obvestila razkrije okno. Pravi izhod uporablja obstoječ postopek trajnega shranjevanja. Obvestila po popolnem končanju procesa niso izvedena. Odpravljena je tudi napačna razveljavitev obvestil drugega obsega ob čiščenju enega obsega in omogočena ponovitev po napaki ustvarjanja sistemskega obvestila.
- Lokalni Node 24: 22/22 usmerjenih preizkusov posodobitev/obvestil uspešnih; celotni namizni npm test 175 uspešnih, 1 preskočen (Windows specifičen), 0 neuspešnih. Sintaksa main.cjs in prepare-business-preview.cjs preverjena. Lokalni testi uporabljajo sintetične podatke, podpisni ključ in simulirano Windows preverjanje; ne dokazujejo dejanskega podpisa izdajatelja ali delovanja fizične sistemske vrstice. Izvedena je primerjava lokalne osnove ffca10d z aktualnim SHA in posodobljena zadevna namizna koda.
- Koda na SHA 72ff93eb2577213e0228d5473c7a70259f7636d7. Windows CI je bil ob preverjanju v čakalni vrsti: 50525401586, 50525401605 (namestitev in nadgradnja), 50525401611 (predogled) in 50525401600 (testi). Namestitvi nisva ponovno ročno sprožila. Novega potrjenega EXE/APK/iOS paketa še ni. Produkcijska veja main, podatki in nastavitve niso spremenjeni. Nobenega dejanskega sporočila ali posodobitve nisem poslal oziroma namestil.


## 19. 12. 2026 – prekinitev namiznih obvestil

Če se med dostavo prekine IPC ali se seja zapira, se že potrjena obvestila shranijo pred zaklepom. Nepotrjena obvestila ostanejo za ponovitev. Dva nova simulirana testa preverjata ponovni zagon in zapiranje med potrditvijo. Lokalni npm test v windows je zaključil 177 testov uspešno, enega preskočil, brez napak. Fizični Windows ni preizkušen.


## 20. 12. 2026 – opomniki po zaprtju razvojnega programa Windows

V nameščenem povezanem Windows paketu je pod Nastavitve → Obvestila po vklopu namiznih obvestil na voljo ločena izbira »Opomniki tudi po zaprtju programa«. Privzeto je izključena. Ob običajnem izhodu po shranjevanju Windows prejme do 64 skupin terminov za 30 dni iz lokalnih podatkov. Uporabljeni so čas Europe/Ljubljana, vrsta dogodka, nastavitve za posamezni račun in že dostavljeni dogodki. Windows ne prejme imen, zneskov, identifikatorjev zapisov ali ključa profila. Ob ponovnem zagonu se preostali termini prekličejo. Če sistem ne potrdi razporeda, aplikacija ponudi vrnitev ali zaprtje brez potrditve. Potrditev urnika ne dokazuje prikaza na zaslonu. Zaklep in odjava ne ustvarita urnika.

Lokalno 14/14 testov obvestil uspešnih, vključno s simulacijo sistemskega klica, premikom ure in poznim odklepom. Celotni npm test 180 uspešnih, 1 preskočen, 1 neuspešen zaradi manjkajočega @supabase/supabase-js v lokalnem okolju. Windows PowerShell, registracija AppUserModelID, dejanska dostava po izhodu in aktivacija ob kliku še zahtevajo preizkus nameščenega paketa. Brez dejanske dostave, sprememb produkcije ali nastavitev uporabnikov. Novi oddaljeni dogodki, spremembe po zaprtju in napake varnostne kopije zahtevajo spletno dostavo. Ta sprememba ne vključuje nativnih telefonov.


## 20. 12. 2026 – varnostni pregled odvisnosti Windows

Pregled 50665794022 je pokazal pet povezanih opozoril zaradi semver 7.7.4 v app-builder-lib (GHSA-rfgr-cjwv-66j6). Za zahtevo ~7.7.3 je nastavljen semver 7.8.6. npm je odstranil ugnezdeno kopijo 7.7.4, različici 5 in 6 ostajata nespremenjeni. Po čisti namestitvi npm ci --ignore-scripts je app-builder-lib uporabil 7.8.6, npm audit je vrnil 0 opozoril. Lokalni npm test z Node 24 je zaključil 182 testov uspešno, 1 preskočen, brez napak. Namestitveni preizkus na Windows je ločen.

## 20. 12. 2026 – namestitev preverjene posodobitve ob izhodu

V povezanem izoliranem paketu Windows z nastavljenim virom in pripetimi javnimi ključi se ob izhodu za pripravljen paket ponudi »Namesti ob izhodu« ali »Pozneje«. Privzeto se posodobitev odloži. Po potrditvi se preverijo izbrana različica in kontrolna vsota, podpis Windows, trajno shranjevanje in veljavnost okna. Med predajo ni novega prenosa ali drugega zagona. NSIS se zažene s /S in ciljno mapo obstoječe namestitve. Po sprejetem zagonu EXE ostane v začasni mapi. Naslednji zagon po odklepu preveri različico in profil ob pregledu posodobitev. Če ostane stara različica, se pri ročnem preverjanju zahteva potrditev končanega namestitvenega procesa pred ponovitvijo. Samodejnega povratka na starejšo različico ni.

Lokalno Node 24, npm test 187 uspešnih, 1 preskočen Windows preizkus, 0 neuspešnih. Pet dodatnih testov vključuje podpisan sintetični prenos do simuliranega zagona, pot s presledki, zavrnjen zagon, zamenjavo okna ter ponovitev pri stari različici. Pravi podpisani nadgradnji je treba še preveriti z dvema podpisanima različicama in namenskim distribucijskim virom. Produkcija in običajni nepodpisani paket ostajata brez distribucijske konfiguracije. Sledi preizkus na fizičnem Windows, čiščenje po uspešni namestitvi in preverjanje povrnitve.

## 20. 12. 2026 – ohranitev opomnikov na zaklenjenem zaslonu

Načrtovanih opomnikov ob zagonu ne prekličemo več pred odklepom. Ob vzpostavitvi namiznih obvestil se prenese odgovornost na odklenjeno sejo. Skupni preklic izvede eno operacijo tudi pri sočasnih zahtevah, ob napaki oznaka ostane za ponovitev. Dodani so preizkus zapiranja in ponovnega odprtja z začasnim profilom ter preverjanje IPC nameščenega paketa. Windows test sestavi predmete WinRT v PowerShellu in uporabi nadomestni zbiralnik brez dejanskega pošiljanja.
Lokalno npm test 188 uspešnih, 2 Windows testa preskočena. Windows CI mora potrditi izvedbo. Prikaza po dejanskem izhodu na fizičnem računalniku in klika na sistemski opomnik še nismo preverili.

Windows CI je pri preizkusu WinRT dosegel časovno omejitev 20 sekund. Zaganjalnik zdaj zapre standardni vhod, izbere besedilni način ter posreduje omejen seznam sistemskih poti in poti profila. Časovna omejitev ostaja enaka.

Končni rezultat za 0af54e9 po neposrednem nalaganju vgrajenega modula Microsoft.PowerShell.Utility in ustvarjanju XML prek WinRT je 190 uspešnih testov brez preskokov v obeh Windows gradnjah. Vsi štirje postopki so uspeli. [Preizkus namestitve in nadgradnje](https://github.com/davidzagi-dr/vsena-1/actions/runs/50667379915) je potrdil komunikacijo za opomnike v zaklenjenem testnem profilu, ponovni zagon ter ohranitev šifriranega projekta in priponke. Dejanska dostava in klik ostajata za ločen preizkus na napravi z dovoljenjem uporabnika.

## 20. 12. 2026 – mobilni opomniki na začetnem zaslonu

Na iPhone in Android je po odklepu na voljo pregled zamud, današnjih obveznosti in naslednjih sedmih dni po času v Ljubljani. Seznam uporablja lokalne podatke, izloči zaključene projekte, osnutke, plačane in razveljavljene račune. Preteklih koledarskih dogodkov ne obravnava kot zamude. Z dotikom se odpre izbran zapis. Prikaz se osveži ob vrnitvi v aplikacijo, po izrisu in vsako minuto. Brez dodatnega shranjevanja podatkov ali pošiljanja sporočil. Sistemska dostava ob zaprti mobilni aplikaciji še ni vključena.

Lokalno preverjena sestava paketa z nadomestno uvodno sliko ter pravila razvrščanja in meje poletnega časa. Test v brskalniku je vključen v mobilni CI, lokalnemu Chromium manjka izvedljiva datoteka.

Potrjeno za 173bbab na GitHubu. Vsi štirje postopki so uspeli, mobilni sklop ima 32 uspešnih testov brez preskokov, med njimi odpiranje pomembnega opravila brez povezave v Chromium in WebKit. [Simulator iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50668267392) je po ponovnem zagonu obnovil projekt in fotografijo ter pripravil PDF. [Android WebView](https://github.com/davidzagi-dr/vsena-1/actions/runs/50668267476) je po ponovitvi gradnje zaradi Maven HTTP 429 potrdil šifrirano hrambo po prisilnem zaprtju, urejanje na dotik in predajo PDF sistemskemu izbirniku brez izbire prejemnika. Podpisovanje nadgradnje telefona je bilo preskočeno. Fizičnih naprav nismo preizkusili.

## 20. 12. 2026 – lokalni sistemski opomniki na iOS in Android

V izvorni testni aplikaciji s samostojnim šifriranim profilom odpri Domov → Opomniki po zaprtju aplikacije. Izberi vrste, uro in dneve ter potrdi vklop. Privzeto izklopljeno. Ločena šifrirana nastavitev na napravi, brez prijave v storitve. Brskalnik in integracijski paket te možnosti nimata.

Po odklepu, shranjevanju sprememb, vrnitvi v aplikacijo in vsako uro v ospredju se uskladijo samo termini aplikacije. Do 48 združenih terminov v naslednjih 30 dneh po ljubljanskem času. Na telefonu ostane splošno besedilo brez podatkov o zapisih. Sistem lahko dostavo zamakne. Prisilna zaustavitev v sistemskih nastavitvah ni podprta. Za podaljšanje urnika ali prevzem sprememb je treba aplikacijo znova odpreti.

Lokalno 36 uspešnih mobilnih testov v Chromium z nadomestno uvodno sliko, vključno s simuliranim vklopom in izklopom, spremembami, zavrnitvijo dovoljenja, ponovitvami in prehodom na poletni čas. Preverjena registracija vtičnika v obeh ustvarjenih projektih. Brez dejanske dostave. Na fizičnih napravah ostaja preverjanje prikaza po običajnem zaprtju in odpiranja aplikacije po dotiku.

GitHub za a045ed7 je uspešno zaključil vse štiri postopke. [Mobilni testi in Android](https://github.com/davidzagi-dr/vsena-1/actions/runs/50670064670) so potrdili 37 testov brez preskokov v mobilnem sklopu, gradnjo in preizkus Android WebView. [Simulator iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50670064747) je obnovil projekt in fotografijo ter pripravil PDF brez povezave. Preizkusi obvestil uporabljajo nadomestni vmesnik. Podpisovanje nadgradnje telefona je bilo preskočeno.

## 20. 12. 2026 – odpiranje mobilnega opomnika po odklepu

Ob dotiku lokalnega obvestila aplikacija po uspešnem odklepu prikaže seznam povezanih zapisov. Med urejanjem opomnik počaka na vrnitev na Domov. Ob izbiri aplikacija znova preveri veljavnost zapisa. Upošteva prvotne povezave do še veljavnih zapisov, izloči prestavljene datume, izbrisane zapise, plačane račune in zaključene projekte. Povezave se hranijo v šifrirani nastavitvi in čistijo ob uskladitvi po sedmih dneh oziroma ob izklopu. Sistemsko obvestilo ostaja brez identifikatorjev poslovnih zapisov.

Lokalno 37 uspešnih testov v Chromium z nadomestno uvodno sliko. Testni vmesnik je simuliral dotik po popolnem zaprtju, ponovni odklep, odpiranje opravila ter ohranitev neshranjenega obrazca. Brez dejanske dostave. Na telefonu je treba preveriti, ali operacijski sistem ob hladnem zagonu posreduje dotik.

GitHub za a0442d2 je potrdil vse štiri postopke. [Mobilni sklop](https://github.com/davidzagi-dr/vsena-1/actions/runs/50672074431) je zaključil 38 testov brez preskokov, vključno s simuliranim dotikom v Chromium in WebKit. Android WebView in [simulator iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50672074445) sta uspešno preverila zagon in obnovitev podatkov. Podpisovanje nadgradnje telefona je bilo preskočeno.

## 20. 12. 2026 – sočasne spremembe istega projekta na več napravah

Pri obstoječih projektih se lahko neodvisno združijo naziv, lokacija objekta, opombe in rok. Pri strankah so podprti telefon, e-pošta in naslov. Če je spremenjeno isto polje na obeh napravah, se prenos ustavi. V pregledu izberi »Predogled mojih sprememb«, preveri prvotno in obe novi vrednosti ter izberi različico za vsako sporno polje. Izbira se prenese po potrditvi. Spremembe mer, statusa, povezav s strankami in finančnih dokumentov ostajajo zunaj samodejnega združevanja po poljih.

Preizkus štirih navideznih naprav je po izgubljeni potrditvi in ponovnem zagonu ohranil vse štiri spremembe brez dodatnega prenosa. Mobilni preizkus na lokalnem strežniku je preveril izbiro lokacije z ene in opombe z druge naprave, ohranitev roka in ponovno branje enega združenega projekta v svežem profilu. Lokalno 192 uspešnih namiznih testov, dva zahtevata Windows. Mobilni sklop v Chromium z nadomestno uvodno sliko je opravil 37 testov. Brez produkcijskih podatkov in fizičnih naprav.

Za bcd2cae je uspelo vseh osem postopkov na GitHubu, vključno s [194 testi Windows](https://github.com/davidzagi-dr/vsena-1/actions/runs/50673419023), [38 mobilnimi testi in Android WebView](https://github.com/davidzagi-dr/vsena-1/actions/runs/50673419007) ter [simulatorjem iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50673419017). Podpisovanje nadgradnje telefona je bilo preskočeno. Sočasno delo na fizičnih napravah s povezanima uporabniškima računoma ostaja za preverjanje v ločenem okolju.

## 20. 12. 2026 – obnovitev po napaki lokalnega shranjevanja

Ob neuspelem zapisu poslovnih podatkov ostane vidno opozorilo z gumbom »Ponovi shranjevanje«. Zadnja poslana različica počaka v pomnilniku. Pri pomanjkanju prostora aplikacija opozori, naj uporabnik sprosti prostor brez brisanja podatkov aplikacije. Nadzorovano zapiranje počaka na zadnje spremembe, tudi če pridejo med zaključevanjem zapisa. Prisilno zaprtje ali izklop naprave pred uspešnim zapisom lahko še vedno izgubi spremembo. Zaščita ne zajema nedokončanih obrazcev ali samostojnih prenosov priponk.

Po ponovnem odprtju brez povezave je mogoče pregledati shranjeni spor in za posamezna polja potrditi izbrano različico. Do razrešitve je urejanje v lokalni seji zaustavljeno. Prenos sledi po ponovni spletni prijavi. Preizkus z umetno napako IndexedDB je potrdil opozorilo, ponovitev, ohranitev spremembe po ponovnem zagonu in prenos na ločeni testni strežnik. Preizkus spora vključuje prekinitev seje, odklep brez povezave in preverjanje združenega zapisa v svežem profilu. Lokalno 197 uspešnih namiznih testov, dva zahtevata Windows, 37 uspešnih mobilnih testov v Chromium z nadomestno uvodno sliko.

GitHub je za ad1a2d2 uspešno zaključil vseh osem postopkov. [Windows](https://github.com/davidzagi-dr/vsena-1/actions/runs/50683351803) je opravil 199 testov in preveril nadgradnjo z ohranitvijo šifriranega projekta in priponke. [Mobilni sklop](https://github.com/davidzagi-dr/vsena-1/actions/runs/50683351769) je opravil 38 testov brez preskokov ter preveril Android WebView. [Simulator iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50683351810) je po ponovnem zagonu obnovil projekt in fotografijo. Podpisovanje nadgradnje telefona je bilo preskočeno. Fizičnih naprav nismo preizkusili.

## 20. 12. 2026 – obnova dostopa do Gmaila in Google Driva

Sočasne obnovitve iste povezave v enem strežniškem procesu si delijo eno zahtevo. Računi, različna dovoljenja in storitve so ločeni. Za kratek izpad strežnika za žetone je predvidena največ ena ponovitev. Omejitev zahtev z daljšim čakanjem in napake preverjanja profila se razlikujejo od izrecnega preklica dovoljenja. Ob zavrnitvi dostopa med branjem Gmaila ali Driva je mogoče branje enkrat ponoviti z obnovljenim dostopom. Pri varnostni kopiji se mora šifrirana povezava še vedno ujemati s prvotno. Pošiljanje, spreminjanje in nalaganje se po tej poti ne ponavljajo.

Prijava v aplikacijo loči začasno nedosegljivost od poteka seje. Ob kratki prekinitvi ponovi samo preverjanje identitete ali odobritve. Prijava je še vedno pogojena z uspešnim preverjanjem obeh. Po neuspelem zapisu v šifrirano shrambo se znova shrani samo zadnja različica prijave. Zakasnjen dogodek po odjavi je ne more obnoviti.

Lokalno 18 uspešnih preizkusov strežniških funkcij s simuliranimi odzivi, 200 namiznih preizkusov in 37 mobilnih v Chromium z nadomestno uvodno sliko. Dva testa zahtevata Windows. Pravih računov ali sporočil nismo uporabili. Spremembe niso nameščene v produkciji. Dolgoročnega delovanja s pravimi dovoljenji ti preizkusi ne dokazujejo.

Dodatno preverjanje z Deno je pokazalo tri napake tipov pri obdelavi bajtov in morebitnih praznih odgovorov zbirke. Manjkajoč zapis povezave zdaj ustavi postopek pred ustvarjanjem mape, nepopoln seznam starih različic pa pred njihovim premikanjem v koš. Obe strežniški funkciji sta po popravku uspešno prestali deno check z lokalno nameščenimi odvisnostmi. Vseh 20 lokalnih strežniških testov uspešnih.

Za 83824da je uspelo vseh osem postopkov na GitHubu, tudi [202 testa Windows in preverjanje prijave v nameščenem paketu](https://github.com/davidzagi-dr/vsena-1/actions/runs/50684823635), [38 mobilnih testov in Android WebView](https://github.com/davidzagi-dr/vsena-1/actions/runs/50684823707) ter [simulator iPhona](https://github.com/davidzagi-dr/vsena-1/actions/runs/50684823719). Podpisovanje nadgradnje telefona je bilo preskočeno. Popravek ea5a6b5 je prestal [22 testov za Google in kopije ter obnovo v začasni zbirki PostgreSQL](https://github.com/davidzagi-dr/vsena-1/actions/runs/50685128114). Naslednji preizkus dolgoročne prijave potrebuje ločeno okolje z odobrenimi testnimi računi.

## 20. 12. 2026 – Točka 8 – Poskusna obnovitev brez prepisovanja

- V nastavitvah Drive v Windows je dodan gumb Poskusna obnovitev. Odobreni skrbnik lahko preveri zadnjo zaključeno kopijo. Uredljive zapise sestavimo v pomnilniku iz zasebne zgodovine v zbirki. Drive sam ne zadošča za obnovo urejanja.
- Ob zaključku kopije shranimo seznam datotek, njihove kontrolne vsote, pričakovane poti priponk in števila zapisov. Preizkus preveri tudi začetek in konec PDF, zavrne spremenjeno kopijo in aktivno kopiranje. Prebere največ pet datotek na zahtevo, največ 24 MiB na datoteko. Odjemalec prejme le povzetek.
- Lokalno je uspelo 21 testov za Drive in Google, preverjanje tipov Deno in preizkus SQL v začasni zbirki PGlite. Windows ima 200 uspešnih testov in dva preskočena. Dodan je namizni preizkus z dvema skupinama datotek.
- Za uporabo je treba v ločenem okolju namestiti migracijo in funkcijo drive-backup ter uspešno zaključiti novo kopijo. Sledi preizkus na čisti napravi z ločenimi podatki. Preizkus ne uvaža podatkov na napravo. Produkcija ostaja nespremenjena.

## 21. 12. 2026 – Točka 8 – Obnovitev v praznem profilu brez omrežja

- Razvojni modul offline-recovery-profile.mjs iz preverjenega načrta in prebranih datotek ustvari ločeno šifrirano zbirko IndexedDB. Preveri števila zapisov, zahtevane poti in vsebino datotek. Vse zapise doda v eni transakciji le, če je zbirka prazna. Omejitvi sta 24 MiB na datoteko in 64 MiB datotek skupaj.
- Preizkus v mobile/recovery-profile.test.mjs uporablja funkcijo reconstruct, izmišljene podatke in nov trajni profil Chromium brez omrežja. Po ponovnem zagonu primerja vse zapise in bajte, dekodira PNG in prebere štiri PDF-je. Po spremembi količine z 2 na 7 preveri zapis še po drugem zagonu. Preveri tudi napačno geslo, drugega uporabnika, poškodovano in manjkajočo datoteko ter zavrnitev ponovnega uvoza.
- Lokalno je uspelo 38 mobilnih testov, 21 testov za Drive in Google ter 200 testov Windows z dvema preskočenima.
- To je razvojni preizkus na simulirani napravi. Ne omogoča prenosa poslovnih podatkov iz uporabniškega vmesnika. Pred uporabo na fizični napravi je treba posebej preizkusiti odobren prenos iz ločenega strežniškega okolja. Običajna sinhronizacija ostane ločena.

## 21. 12. 2026 – Točka 9 – Projekt, ponudba in osnutek računa

- Ob ponovnem shranjevanju mer se popust upošteva tudi pri dodatnih postavkah. Spremembe mer ne spreminjajo plačane ali potrjene ponudbe in ponudbe z izdanim računom. Odpiranje ponudbe ohrani shranjeno prvo vrstico.
- Obrazec ponudbe omogoča shranjevanje s pripravo računa s postavkami ali zbirnega računa. Pri prenosu vseh postavk se ohranijo količine, enote, cene, popust in DDV. Prva vrstica vsebuje tudi sklic na ponudbo. Zbirna postavka že vključuje popust.
- Hitri prenos s seznama ali iz projekta pri več postavkah prenese vse, pri eni ohrani zbirno obliko. Ponoven prenos odpre obstoječi račun brez prepisovanja. Novi osnutek nima številke ali datuma plačila. Izdaja še vedno zahteva ločeno potrditev.
- Lokalno je uspelo 204 testov Windows z dvema preskočenima in vseh 38 mobilnih testov. V brskalniku brez omrežja smo preverili 125 + 3 × 25 EUR, 10 % popusta, osnovo 180 EUR in 197,10 EUR z 9,5 % DDV. Uporabili smo le izmišljene podatke.

- Po preizkusu Windows je zgornji gumb Naredi račun spet na prvotnem mestu. Preveri in shrani odprti obrazec pred prenosom. Mobilni test odpre shranjeno ponudbo, dopiše montažo in preveri tako zgornjo bližnjico kot izrecni prenos vseh postavk.

## 21. 12. 2026 – Točka 11 – Končni preizkus poslovnega poteka

Bančna povezava je na željo uporabnika izpuščena. Spremembe so samo na windows-development.

- Poslovni datum, menjava leta in prikaz današnjega dne v koledarju upoštevajo slovenski čas. Številčenje novih ponudb uporablja štiri mesta, upošteva starejše številke in koš. Urejanje in obnova zaznata podvojene številke z različnim številom začetnih ničel.
- Obrazec ponudbe ob prehodu v plačano stanje shrani datum, ob ponovnem shranjevanju ohrani že vpisani datum in ob umiku plačila počisti datum. Odpiranje potrjene ponudbe ohrani njeno stanje. Samodejni zamudniki izključujejo zapise brez številke.
- Razširjen preizkus Windows s simulirano povezavo preverja projekt, stranko, izmere, koledar, ponudbo, popust, izdajo in plačilo testnega računa, enkratno štetje prihodkov, koš in vnovični zagon brez povezave. Preizkus uporablja samo izmišljene podatke.
- Lokalno je uspelo 207 testov Windows z dvema preskočenima in vseh 38 mobilnih testov. Dodana sta preverjanje poletnega časa in prehod s 31. decembra na 1. januar v Sloveniji.

## 21. 12. 2026 – Točka 12 – Predaja testnih paketov 7854fe5

- [Navodila za namestitev in preizkus](PREIZKUS-7854fe5.md) opisujejo lokalne pakete Windows in Android, arhiv arm64 ter simulator iOS. Paketi so izdelani iz 7854fe59c7ff1e58de6e4ab688b68b93d8b76755. Ta sprememba dodaja orodje za predajo, preizkuse in navodila brez poseganja v izvorno kodo nameščenega programa.
- Orodje tools/prepare-preview.py preveri vse tri izvorne ZIP-e, revizijo, notranje vsote in mobilna profila. Dve pripravi sta dali štiri bajtno enake datoteke. Štirje negativni testi so uspeli.
- V gradnji Windows je uspelo 209 testov brez preskokov, tudi priprava sistemskih obvestil brez dostave. Namestitev, nadgradnja in ponovna namestitev so ohranile šifriran projekt s priponko. Mobilna preizkusa sta uspela na emulatorju Android in simulatorju iOS. Ponovljenih je bilo 21 preizkusov za Google in Drive ter dva za ločitev obvestil.
- Fizične naprave, podpisana distribucija, aktivna dostava obvestil pri zaprtem programu, povezava Google in obnova na novi napravi še niso potrjene. Prehod v produkcijo ni izveden.

## 21. 12. 2026 – Povezana mobilna različica in osebni opomniki

- Povezani testni različici za Android in iOS vključujeta vtičnik LocalNotifications. Pri izdelavi preverimo njegovo registracijo. Osebna pravila in povezave do zapisov so šifrirani ločeno po uporabniku in okolju. Odprejo se po odobreni prijavi ali odklepu že shranjenega profila.
- Ob shranjevanju, sinhronizaciji in lokalnem delu se urnik osveži iz podatkov urejevalnika. Obvestilo ne vsebuje podatkov strank. Meni Več omogoča odjavo in zaklep brez povezave. Odjava izključi osebni urnik. Napaka preklica sproži opozorilo in ne prepreči odjave.
- Integracijski preizkus na lokalnem strežniku preveri zavrnjeno prijavo, dovoljenje na izrecno zahtevo, spremembo urnika, izbris opravila brez povezave, ponovno prijavo, odjavo in ločitev nastavitev drugega uporabnika. Sistemske klice beleži v pomnilnik. Lokalno je uspelo 38 mobilnih in 207 testov Windows z dvema preskočenima.
- Na voljo je samo produkcijski projekt Supabase brez razvojnih vej. Povezava z dejanskim testnim strežnikom in prikaz po zaprtju na fizičnih telefonih še nista preverjena. Paketi 7854fe5 ostajajo lokalni in nespremenjeni.

## 21. 12. 2026 – Varne ponovitve posodobitev Windows in zadnji pregled urejanja

- V ločeni različici z omogočenimi posodobitvami se ob začasni napaki povezave prenos ponovi največ dvakrat, po 5 in 20 sekundah. Delne datoteke se odstranijo. Vsak poskus ponovno prebere opis izdaje. Izhod prekine čakanje. Napačna vsebina, zavrnjen dostop in odgovor z Retry-After ne sprožijo hitrih ponovitev.
- Po neuspešnem preverjanju se prejšnji paket odstrani. Potekle posodobitve ni mogoče izbrati. Pred zagonom namestitve se znova preverijo zaklep urejanja, stanje sinhronizacije, različica lokalnih zapisov in spremembe vrste priponk. Ob spremembi se namestitev ustavi, urejevalnik pa sprosti.
- Dodani so preizkusi prekinjenega prenosa, omejitve poskusov, izhoda, poteka veljavnosti in zavrnitve namestitve ob poznih spremembah. Preizkus aplikacije Windows po pripravi posodobitve doda prenos praznega testnega osnutka in zahteva ponovno pripravo.
- Lokalno je uspelo 214 testov, dva sta bila preskočena. Posodobitev še vedno zahteva odobritev ob izhodu. Noben vir izdaj ali produkcijska nastavitev ni bil spremenjen.

## 21. 12. 2026 – Sočasno shranjevanje projekta na telefonu in računalniku

- Če druga naprava shrani spremembe med branjem in zapisom, aplikacija ponovno prebere novejšo različico in primerja spremembe. Ob ponavljajočih se sočasnih zapisih po največ treh poskusih ohrani čakajoči zapis za naslednji cikel. Zastareli odgovor ne sproži takojšnjega ponovnega pošiljanja.
- Cele mere z ene naprave se lahko združijo z neodvisnimi opombami ali rokom druge naprave. Dve različni predlogi mer za isti projekt se obravnavata kot dve različici vseh mer. Uporabnik izbere eno od njiju. Sprememba stranke hkrati s spremembo mer zahteva ločen pregled. Pravila za finančne dokumente ostajajo enaka.
- Pri izbiri med spornimi polji ni vnaprej izbrane vrednosti. Potrditev je mogoča po izbiri vseh prikazanih vrednosti. Preizkusi na simuliranih napravah vključujejo sočasni zapis, prekinitev, obnovitev osnutka po zagonu in spremembo izbire pred potrditvijo.
- Lokalno je uspelo 220 preizkusov Windows z dvema preskočenima in 38 mobilnih preizkusov. Brez produkcijske povezave ali sprememb nastavitev.

## 21. 12. 2026 – Primerjava naprave in skupne testne zbirke

- V povezanih testnih paketih Windows in mobilne aplikacije je v Nastavitvah gumb »Preveri povezavo«. Prikaže različico strežnika, števila zapisov in primerjavo vsebine strank, projektov, ponudb in računov. Vrstni red zapisov šteje, vrstni red ključev ne. Preverjanje ne zapisuje podatkov in ne zajema datotek.
- Po branju podatkov se še enkrat preverita račun in odobritev. Ob zamenjavi računa ali preklicu dostopa se odgovor zavrže. Prazen objekt, polje ali neveljavna vrednost namesto zbirke se zavrne.
- Lokalno je uspelo 225 testov za Windows (2 preskočena) in 38 mobilnih, vključno s preverjanjem gumba brez zapisov v simuliranem okolju. Paketi ostajajo omejeni na windows-test. Za preizkus na fizičnih napravah še potrebujemo ločeno okolje ter dva odobrena testna računa.

## 21. 12. 2026 – Preklic dostopa med delom z dvema računoma

- V povezani testni različici za Windows in telefone preverjanje poslovnih podatkov in priponk uporablja isti zaklep seje. Ko preverjanje zazna drug račun ali potrjeno odsotnost odobritve, aplikacija skrije vsebino, odstrani bližnjice za lokalni vstop tega uporabnika in zahteva spletno prijavo. Šifrirane zbirke ostanejo na napravi.
- Po prenosu datoteke in seznamov se odobritev preveri znova. Zapoznel uspešen odgovor ne odklene seje. Ob začasni napaki preverjanja se zahteva zavrne brez odstranitve lokalnega dostopa. Povsem nepovezana naprava ne more sama zaznati preklica.
- V simulaciji dveh računov je drugi po zaklepu prvega ohranil dostop. Lokalno je uspelo 229 testov za Windows (2 preskočena) in 38 mobilnih. Ločenega projekta ali razvojne veje Supabase še ni. Preizkus na fizičnih napravah ostaja odprt. Produkcijskih podatkov in nastavitev nismo spreminjali.

## 21. 12. 2026 – Izbira računa na skupni napravi

- Povezani testni paketi za Windows in telefone imajo gumb »Zamenjaj račun«. Pred preklopom se preveri shranjevanje in sproži preklic opomnikov. Lokalni profil ostane na napravi. Nadaljevanje shranjene prijave zahteva predhodno izbrano ohranitev prijave, lokalno geslo in spletno odobritev. Odjava odstrani bližnjice za lokalni vstop tega uporabnika.
- Izbirnik prikaže delno zakrite naslove obstoječih lokalnih profilov. Izbira počisti gesli in potrditveno polje. Med prijavo je izbira zaklenjena. Pri novi in obnovljeni Googlovi prijavi e-pošta izvira iz istega preverjenega računa kot ID za preverjanje odobritve. Ob neujemanju se shramba ne odpre.
- Lokalno je uspelo 232 preizkusov za Windows z dvema preskočenima in 38 mobilnih. Uporabili smo simulirana računa. Preizkus dejanskih Google računov na fizičnih napravah v ločenem okolju ostaja odprt. Produkcija je nespremenjena.

## 21. 12. 2026 – Prenosi fotografij in branje Gmaila na telefonu

- Prikaz loči usklajene poslovne podatke od čakajočih priponk in izbrisov. Število se obnovi iz šifrirane čakalne vrste. Po uskladitvi projektov se prenos znova poskusi. Lokalno izbrisana fotografija se ob naslednjem zagonu izloči iz čakalne vrste, potrjeni izbrisi se ne pošiljajo znova.
- Povezani mobilni testni paket bere že povezan testni Gmail prek ločenega strežnika. Omogočeni so stanje računa, mape, iskanje, štetje neprebranih, ogled sporočil in priponke. Odobritev se preveri pred prenosom in po njem. Pošiljanje, spreminjanje oznak in povezovanje novega nabiralnika so v tem mobilnem načinu izključeni.
- Lokalno je uspelo 237 preizkusov za Windows (2 preskočena) in 38 mobilnih. Simulirana računa sta odprla vsak svojo pošto in izvedla iskanje. Preizkus na fizičnih napravah z ločenim strežnikom in resničnima računoma ostaja odprt. Brez pošiljanja sporočil ali sprememb v produkciji.

## 21. 12. 2026 – Lokalna priprava mobilne pošte in pregled priponk

- V mobilnem Gmailu »Pripravi sporočilo« odpre lokalni osnutek za trenutni profil. Prejemnika lahko vpišeš ali izbereš stranko. Besedilo in izbor priponk ostaneta v pomnilniku do prekinitve seje ali potrjenega čiščenja osnutka. Menjava stranke odstrani tudi lokalno izbrane priponke.
- Predogled uporablja tiskovni predlogi ponudbe in izdanega računa ter pretvorbo slik v PDF. Priponke lahko odpreš posamično v obstoječem mobilnem prikazu za izvoz. Preveri se naslov, osnovna zgradba PDF in skupna meja 6 MB. Neizdanega računa ni mogoče dodati v predogled.
- Mobilni paket ne vsebuje postopka pošiljanja. Brez podpisa, shranjevanja v Gmail ali dejanskih sporočil. Preizkus v simuliranem mobilnem brskalniku vključuje tri prenesene PDF-je, zavrnitev neizdanega računa in neveljavne datoteke ter čiščenje osnutka. Lokalno je uspelo 38 mobilnih in 237 testov za Windows z dvema preskočenima. Preizkus na fizičnih telefonih ostaja odprt.

## 21. 12. 2026 – Šifrirani mobilni osnutek in poslovni podpis

- En osnutek na uporabnika, napravo in testno okolje. Po kratkem premoru med urejanjem se lokalno shranijo prejemnik, stranka, zadeva, besedilo, izbor dokumentov in projektnih fotografij ter datoteke iz naprave. Datoteke so šifrirane ločeno in ne gredo v čakalno vrsto za pošiljanje. Projektne priloge in dokumenti so sklici na trenutno vsebino.
- Ob odprtju urejevalnika se prikaže besedilo privzetega podpisa iz povezanega testnega Gmaila. Predogled doda lokalni logotip. Brez dostopa do Gmaila se uporabi zadnje shranjeno besedilo ali podatki iz tiskovne predloge. Oblikovanje HTML in zunanje slike se ne naložijo.
- Ob neuspešnem shranjevanju je na voljo ponovni poskus. Obnovitev je zanesljiva po potrditvi zapisa na napravi. Osnutki se ne prenašajo v Gmail ali med napravami. Pošiljanje ostaja izključeno.
- Lokalno je uspelo 38 mobilnih testov in dodaten test zaporednih zapisov po napaki ter 237 testov za Windows z dvema preskočenima. Simulacija preverja obnovitev brez interneta s podpisom in bajti fotografije ter preklop med uporabnikoma na isti napravi. Dejanska računa in fizična telefona niso bili uporabljeni.

## 21. 12. 2026 – Preverjanje nočne kopije in poskusna obnovitev na telefonu

- V Nastavitvah povezanega mobilnega preizkusa lahko odobreni skrbnik preveri čas zadnje uspešne kopije in izvede poskusno obnovitev. Mobilni vmesnik dovoljuje samo status in poskusno obnovitev. Dostop pred in po odzivu preveri tudi aplikacija.
- Windows in mobilni prikaz opozorita na manjkajočo kopijo po predvidenem terminu. Upoštevata slovenski čas, prvi jesenski termin ob 2.00 in spomladanski ob 3.00. Preizkus preveri napredovanje za pet datotek oziroma zadnji krajši sklop, isto časovno oznako, skupno število in števila zapisov v vseh sklopih. Zaprtje pogleda ustavi nadaljnje zahteve.
- Lokalno je uspelo 11 preizkusov kopiranja in obnovitve na simuliranem Drivu, 39 mobilnih in 242 za Windows z dvema preskočenima. V simulaciji je skrbnik preveril šest datotek, drugi račun je dobil zavrnitev. Urnik v izoliranem okolju ostaja izključen. Dejanski nočni zagon in obnovljivost produkcijske kopije nista preverjena. Brez pisanja v Drive ali proizvodno bazo.

### Uskladitev preizkusa Windows

- Simulirani strežnik pri poskusni obnovitvi vrne čas kopije v obliki ISO kot dejanski vmesnik. Dodan je preizkus zavrnitve neveljavnega datuma. Vseh pet lokalnih preizkusov preverjanja kopij je uspelo.

## 21. 12. 2026 – Opomniki po zaprtju aplikacije

- Telefon združi vse vrste opomnikov za isto minuto, preden izbere prvih 48 terminov v naslednjih 30 dneh. Windows obdrži omejitev 64 skupin. Oba načrtovalnika zavrneta neveljavne koledarske datume.
- Na strani Domov je v razdelku »Opomniki po zaprtju aplikacije« gumb »Preveri urnik telefona«. Prikaže potrjene prihodnje termine, število odloženih terminov in pretekle termine zadnjih sedmih dni. Prikaz je vezan na odklenjeni profil in aktualne zapise. Pretekli termin sam ne dokazuje, da je sistem prikazal obvestilo. Po odprtju aplikacije se urnik osveži.
- Ob počasnem zagonu simulatorja iOS se zagon po preverjanju pripravljenosti ponovi največ enkrat, če še ni poročila. Uspeh še vedno zahteva oba rezultata aplikacije po zagonu in ponovnem odprtju.
- Lokalno je uspelo 42 mobilnih testov in 243 testov za Windows z dvema preskočenima. Uporabljen je simuliran sistem obvestil. Dejanski prikaz na fizičnih napravah po zaprtju ostaja nepreverjen. Brez posega v produkcijo ali pošiljanja dejanskih obvestil.
