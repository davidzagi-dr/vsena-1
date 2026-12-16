# Preizkus dejanskega Googla v ločenem okolju

Ta dokument ne dovoljuje namestitve ali sprememb v poslovnem Supabasu oziroma v poslovnem Google računu. Ne uporabimo kopije poslovnih podatkov. Poslovna spletna aplikacija in urnik ostaneta nespremenjena.

## Predpogoji za en testni krog

- Nov ali že odobren ločen Supabase projekt z lastno zbirko in priponkami, napolnjen zgolj z izmišljenimi podatki. Stare migracije z urnikom ne izvajamo nespremenjene v testnem projektu: vsebuje poslovni naslov. Po namestitvi preverimo, da ni aktivnega kopiranja na poslovni naslov.
- Ločen Google OAuth odjemalec in dva testna Google računa, ki nista v uporabi za poslovno ali osebno pošto. V Supabasu ustvarimo in odobrimo le njuni testni identiteti. Zasebnih ključev, žetonov ali gesel ne zapišemo v dnevnik ali GitHub.
- OAuth povratni naslovi Edge funkcij morajo biti na točnem testnem projektu: `https://<test-project>.supabase.co/functions/v1/gmail-api` in `.../drive-backup`. Google prijava prek Supabase Auth ima svoj povratni naslov; za namizno prijavo se uporabi ločen build ter omejena loopback pot. Za spletni povratek Gmail uporabimo drug HTTPS izvor, nikoli poslovne aplikacije.

## Nastavitve testnega projekta

| Nastavitev | Kaj sprejme |
| --- | --- |
| `KAMENZAGI_GOOGLE_ISOLATED` | `1`. Z zavrnjeno izolacijo poslovni projekt ne preklopi na testno vedenje. |
| `KAMENZAGI_STAGING_SUPABASE_ORIGIN` | Natančen javni izvor testnega Supabase projekta, brez zaključne poševnice. Ujemati se mora z `SUPABASE_URL`. |
| `KAMENZAGI_STAGING_APP_URL` | Ločen HTTPS povratni naslov za brskalnik, brez poizvedbe ali fragmenta. |
| `KAMENZAGI_STAGING_GMAIL_ACCOUNTS` | Z vejico ločena dovoljena testna Gmail naslova. Prazen seznam nikogar ne odobri. |
| `KAMENZAGI_STAGING_DRIVE_ADMIN_ID` in `KAMENZAGI_STAGING_DRIVE_EMAIL` | ID odobrenega testnega skrbnika in naslov namenskega testnega Drive računa; za test samo Gmaila sta lahko oba prazna. |

Uporabimo izključno ločene vrednosti za Google odjemalca in šifrirni ključ Gmaila. [Supabase: nastavitve Edge funkcij](https://supabase.com/docs/guides/functions/secrets).

## Preizkus

1. V namiznem paketu z izrecnim testnim izvorom preverimo prijavo, obnovitev seje, odjavo in zavrnitev neodobrene identitete.
2. Z obema testnima računoma preverimo stanje Gmaila, iskanje, HTML, priponke, neprebrano pošto in osveževanje. Preverimo, da napačen račun ne more zaključiti povezovanja. Testni Gmail je samo za branje: funkcija zavrne pošiljanje in spremembe tudi pri veljavnem žetonu. Scenariji pošiljanja, odgovora in premika v koš ostanejo simulirani.
3. Na testnem Drive računu z dobesedno izmišljenimi PDF-ji in slikami izvedemo ročno kopijo. Preverimo isto mapo pri ponovitvi, nespremenjene zgoščene vrednosti in prejšnjo pripeto različico po spremembi. Kopije odpremo v drugi prazni testni zbirki, ne v izvorni. Funkcija v tem okolju ne sprejme urnika.
4. Izid zabeležimo posebej za pravega ponudnika in za simulirane teste. Ničesar ne objavimo v produkcijo.

Za prvo kopijo na praznem projektu je pripravljena in izolirano testirana migracija `20261208104157_drive_readable_checkpoint_bootstrap`. Ne prepisuje zgodovine in ne zahteva kopije produkcijske vrstice. Namestitev samo v ločeni testni zbirki; produkcijska namestitev potrebuje izrecno odobritev. Lokalni označevalnik trenutne kopije ni Drive ID in nikoli ne vstopi v čiščenje oddaljenih datotek.

## Preverjanje objavljene mobilne povezave

Po pripravi ločenega okolja iz mobile/README.md objavi datoteki iz site/.well-known/ na namenski poddomeni auth-test. Na poti /oauth/mobile/callback vrni vsebino callback.html neposredno, s Cache-Control no-store in Referrer-Policy no-referrer. Na tej poti izključi beleženje poizvedbenih parametrov. Uporabi testni Team ID in prstni odtis certifikata dejanskega integracijskega paketa.

V korenu repozitorija z istimi spremenljivkami kot pri pripravi povezav izvedi `node scripts/preveri-google-povratek.mjs`. Ukaz prebere samo javne datoteke in povratno stran brez kode ali prijavnih podatkov. Zavrnitev preusmeritve, nepravilnega podpisa ali predpomnjenja najprej odpravi na testni domeni. Za lokalno simulacijo uporabi `node --test scripts/preveri-google-povratek.test.mjs`.

Po uspehu v podpisanem testnem paketu odpri sistemsko prijavo. Preveri zavrnitev neodobrenega uporabnika, vrnitev v aplikacijo, odjavo in prijavo drugega odobrenega računa. Ob menjavi mora biti pošta prvega računa nedostopna.
