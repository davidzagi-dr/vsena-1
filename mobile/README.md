# kamenZAGI: mobilni predogled

Izolirani **test z izmišljenimi podatki**, ne različica za poslovno delo. Uporablja isti `index.html`, obrazce in šifrirano shrambo kot namizni predogled. Ne vsebuje povezave do poslovnega Supabase, sej Google ali drugih oddaljenih storitev. Namestitev domače ikone ne pomeni, da deluje kot produkcijska aplikacija.

## Spletni preizkus

```sh
npm ci --prefix windows --ignore-scripts
npm ci --prefix mobile --ignore-scripts
npm run prepare:preview --prefix mobile
```

Strezi `mobile/www` na ločenem varnem naslovu (localhost ali HTTPS), ne na običajni domeni. Končno izdelane datoteke shrani v vgrajeni predpomnilnik samo za aplikacijsko lupino. Poslovna vsebina se ne shrani v Cache Storage ali nešifrirani localStorage. Po prvem odprtju je mogoče prekiniti povezavo, stran znova odpreti in delati v lokalni testni shrambi. Pri brisanju brskalniških podatkov se izgubi tudi lokalni testni profil.

Za ponovitev: v `mobile` namesti Playwrightova Chromium in WebKit ter izvedi `KAMENZAGI_WEBKIT=1 npm test`. Oznaki Pixel/iPhone določata emulirano velikost; test ni bil opravljen na fizičnem telefonu.

## Izvorna paketa

Uporabljen je ločen identifikator: `si.zagorc.kamenzagi.mobile.preview`. `npm run android:init --prefix mobile` ustvari lokalni projekt Android; `npm run ios:init --prefix mobile` ustvari projekt Xcode. Androidova predloga nima dovoljenja za nešifriran promet ali samodejno varnostno kopiranje aplikacijskih podatkov. iOS prevajaj na macOS z Xcode; izvorni test ne uporablja računa Apple Developer. V CI se preverja sestavljanje razvojnega APK oziroma različice za iOS simulator, brez objave ali produkcijskih ključev.

Še za preveriti na telefonih: podpora za WebCrypto, IndexedDB in Web Locks v vgrajenem WebView, fotografiranje s kamero, ohranitev shrambe po nadgradnji, PDF izvoz, prijava in sinhronizacija z ločenim strežnikom ter obvestila. Na napravi, ki ne podpira varne shrambe, predogled opozori; ne preklopi na nešifrirano shranjevanje. Pred poslovno različico sta potrebna tudi ločeno podpisovanje in odobritev objave.

## Ločeni integracijski preizkus

`npm run prepare:integration --prefix mobile` ustvari **ločeni** izhod `www-integration` samo z izrecnim naslovom in javnim ključem testnega projekta. Uporablja enaka stroga pravila kot [izolirani Windows preizkus](../docs/google-isolated-check.md): `KAMENZAGI_INTEGRATION_BUILD=1`, `KAMENZAGI_ISOLATED_ORIGIN`, `KAMENZAGI_ISOLATED_PUBLIC_KEY` in pri gostovanem Supabase še točen `KAMENZAGI_ALLOWED_STAGING_ORIGIN`. Poslovni projekt in nejasna nastavitev se zavrneta. Običajna namestitvena paketa še naprej uporabljata samo `www` brez strežniških povezav.

Mobilni integracijski izhod sprejema le sintetično prijavo v dejansko izolirani preizkus. Testni lokalni strežnik preveri odobritev, šifrirani offline vnos, ponovno prijavo, zlitje dveh sprememb ter prenos iste fotografije na drugi profil. To ni mobilna Google prijava in ni preverjanje na pravem gostovanem projektu.
