# kamenZAGI · testna različica 7854fe5

Paketi iz veje windows-development z dne 21. 12. 2026 so namenjeni izmišljenim podatkom. Vsaka naprava ima ločeno lokalno shrambo. Ta različica ne prenaša podatkov med napravami. Za odklepanje uporabi ločeno testno geslo z vsaj 12 znaki. Pri ponovnem zagonu uporabi isto geslo.

## Namestitev

- **Windows** – odpri kamenZAGI-Windows-test-7854fe5.exe na testnem računalniku. Gre za nepodpisan razvojni namestitveni program. Če ga Windows blokira, ne izključuj zaščite. Po namestitvi pričakuj okno »Odkleni testno shrambo«. Za preizkus v ozadju je v sistemski vrstici možnost »Skrij v sistemsko vrstico«. Popoln izhod zaustavi to različico.
- **Android** – kamenZAGI-Android-test-7854fe5.apk je paket za ločeno preizkusno napravo. Uporablja začasni testni podpis. Če telefon zavrne posodobitev, ne odstranjuj obstoječe namestitve s podatki. Odstranitev lahko izbriše njeno lokalno shrambo. Za nadaljnje nadgradnje bo potreben dosleden podpis.
- **iPhone** – kamenZAGI-iphone-arm64-7854fe5.zip vsebuje nepodpisan arhiv Xcode. Za namestitev na fizični telefon sta potrebna ustrezen podpis in odobreno zagotavljanje aplikacije za napravo. kamenZAGI-simulator-7854fe5.zip vsebuje App.app za simulator v Xcode na Macu. Nobeden od arhivov se neposredno ne namesti na iPhone.

## Preizkus na posamezni napravi

1. Ustvari projekt »Testna polica«, izmišljeno stranko ter rok. Pri merah izberi PRAZEN LIST, ceno 125 EUR in DDV 9,5 %. Dodaj poskusno fotografijo.
2. Pripravi ponudbo in dodaj montažo, tri ure po 25 EUR. Vnesi popust 10 %. Osnova mora biti 180 EUR in končni znesek 197,10 EUR. Preveri PDF.
3. Izberi »Shrani in pripravi račun s postavkami«. Preveri dve postavki, sklic na ponudbo in prazno številko osnutka. Ne izdajaj poslovnega računa.
4. Po končanem shranjevanju zapri program in brez povezave spet odkleni testno shrambo. Preveri projekt, mere, fotografijo in osnutek. Preizkusi še napačno geslo. Program mora ostati zaklenjen.
5. Na napravi zabeleži sistem in različico, rezultat ter morebitno sporočilo napake. Ne zapisuj gesel, žetonov ali poslovnih podatkov.

## Kaj je še odprto

- V privzetem paketu Windows ni aktivnega kanala za samodejne posodobitve ali sistemskega razporejanja po popolnem izhodu. V izolirani povezani različici preveri preverjanje podpisa, zavrnitev neveljavne posodobitve, varno namestitev po odobritvi in obnovitev po prekinitvi. Pri obvestilih loči skrito okno od zaprtega programa. Dostava na fizičnih napravah še ni potrjena.
- Google, Gmail in Drive so preverjeni s simuliranimi povezavami. V ločenem okolju z odobrenimi testnimi računi ostajajo prijava, ločitev pošte obeh uporabnikov, predogled priponke brez pošiljanja ter obnovitev iz nove kopije na prazno napravo.
- Pred prehodom na poslovne podatke preveri, da kopija omogoča obnovo, ter preizkusi spremembe istega projekta na dveh napravah med prekinitvijo povezave. Prehod zahteva izrecno odobritev. Ohranita se obstoječa produkcija in veja main.

## Ponovitev preverjanja paketov

Izvorna koda paketov je [7854fe5](https://github.com/davidzagi-dr/vsena-1/commit/7854fe59c7ff1e58de6e4ab688b68b93d8b76755). Uporabi preverjeno datoteko tools/preview-7854fe5.json iz te veje. Vanjo so vključeni identifikatorji in SHA-256 za tri izvorne arhive GitHub Actions, pridobljene iz naslednjih postopkov.

- [Windows](https://github.com/davidzagi-dr/vsena-1/actions/runs/50737173916) – 17410784597.zip
- [Android](https://github.com/davidzagi-dr/vsena-1/actions/runs/50737173925) – 17411128633.zip
- [iOS](https://github.com/davidzagi-dr/vsena-1/actions/runs/50737173937) – 17410578760.zip

Arhive shrani v vhodno mapo pod navedenimi imeni. V korenu repozitorija izvedi spodnja ukaza. Izhodna mapa mora biti nova. Preverjanje vsot ni nadomestilo za podpis izdajatelja.

```sh
python3 tools/test_prepare_preview.py
python3 tools/prepare-preview.py tools/preview-7854fe5.json vhod izhod
```
