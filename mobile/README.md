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

### Priprava mobilne Google prijave (še brez izvorne povezave)

`mobile-oauth-handoff.mjs` pripravlja enkratni povratek za Google PKCE. Skrbno ločuje izvor izoliranega Supabase in izvor aplikacijske povezave. Povratek zahteva točno pot `/oauth/mobile/callback`, enkratni `kz_state` in kodo; preverjanje zavrne druge cilje, implicitne žetone, ponovitve in potek. Pri prekinitvi procesa ni obnovitve poskusa: prijavo je treba začeti znova, ker preverjevalnik PKCE ostane samo v pomnilniku. Test uporabi dejanski SDK in lokalni prestreznik zahtev, ne Googlovega računa.

Pred vključitvijo gumba je treba ustvariti namenski HTTPS naslov, dokazati njegovo povezavo s podpisanim testnim Android paketom (App Links) in iOS paketom (Universal Links) ter testno pravilo Supabase omejiti na ta naslov, točno pot in parameter `kz_state`. Ne dovoli splošnega vzorca gostitelja ali drugih poti. Preveri, da izbrana različica Supabase ohrani parameter po Google povratku. Povratna spletna stran naj ne prikaže ali zabeleži kode in naj ne vsebuje zunanjih virov. Nato poveži sistemski brskalnik, sprejem dogodka med odprto aplikacijo in iztek/preklic ter ob zaključku pred odprtjem poslovnega pogleda preveri odobritev na strežniku. Za prijavo ne dodajaj dovoljenj Gmail ali Drive. Privzeti predogled in mobilni integracijski brskalnik za zdaj Google gumba ne prikazujeta.

Za pripravo lokalnih datotek povezave uporabi `npm run prepare:staging-links --prefix mobile -- /pot/do/novega-imenika` z izrecno konfiguracijo. Ukaz nima dostopa do spleta, ne spreminja nastavitev Supabase ali Googla in zavrne že obstoječi ciljni imenik:

- `KAMENZAGI_INTEGRATION_BUILD=1`, enaki vrednosti `KAMENZAGI_ISOLATED_ORIGIN` in `KAMENZAGI_ALLOWED_STAGING_ORIGIN` ter ustrezen `KAMENZAGI_ISOLATED_PUBLIC_KEY` ločenega Supabase.
- Enaki vrednosti `KAMENZAGI_MOBILE_TEST_LINK_ORIGIN` in `KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN`: namenski izvor HTTPS oblike `https://auth-test.<domena>` brez poti.
- `KAMENZAGI_MOBILE_TEST_ANDROID_SHA256` za Android in/ali `KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID` za iOS. Gesla, zasebni ključi in žetoni niso potrebni.

Izhod vsebuje izključno konfiguracijo za `si.zagorc.kamenzagi.mobile.integration`, ne za prenosljivi privzeti predogled. Androidov filter omeji odpiranje na točno pot; Applova datoteka AASA omeji enako pot na navedeno aplikacijo, entitlement pa na namensko poddomeno. Spletni rezervni prikaz je statičen in ne prikaže prejetih parametrov. Za nastavitev preveri [Android App Links](https://developer.android.com/training/app-links/add-applinks) in [Apple Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains). Upoštevaj tudi navodila za izklop beleženja parametrov na povratni poti v ustvarjenem `SETUP.txt`.

`native-google-flow.mjs` sprejme vtičnika App in Browser prek adapterja: pred odpiranjem sistemskega brskalnika naroči sprejem `appUrlOpen`, po eni veljavni kodi pa počaka na strežniško odobritev in odstrani poslušalec. Aplikacija ne uporablja povratnega URL-ja kot naslova za navigacijo WebView. Adapter je preizkušen s sintetičnimi vtičniki, vendar še ni vključen v običajni predogled ali povezan s podpisanim paketom.

### Ločen izhod z gumbom za testno Google prijavo

`npm run prepare:google-staging --prefix mobile` poleg nastavitev za testne povezave zahteva `KAMENZAGI_MOBILE_TEST_EMAILS`: od enega do štiri izrecno navedene testne račune, ločene z vejicami. Izpiše samo ločene datoteke v `www-native-google`; ne zamenja privzetega predogleda, ne objavlja in ne podpisuje. Ta izhod je laboratorijski in ni za javno deljenje. Prilagojen izvorni paket še potrebuje vtičnika App in Browser, svojo identiteto paketa ter že pripravljena iOS/Android pravila povratne povezave. Gumb je izključen v običajnem brskalniku in brez obeh izvornih vtičnikov. Potek uporabi sistemski brskalnik, zahteva odobritev in omogoča preklic. V tej fazi izhod ni namestljiv paket in Google, Gmail ter Drive v njem niso povezani v produkcijo.

Ko je `www-native-google` pripravljen, v nov imenik ustvari razvojni izvorni projekt z `npm run prepare:google-native-shell --prefix mobile -- /pot/do/novega-imenika` (uporabi iste testne nastavitve). Orodje preveri, da izhod vsebuje natanko iste odobrene testne naslove, namenski gostitelj in ločeni Supabase. Obstoječega imenika ne prepiše. V novem imeniku izvedi `npm ci` in nato `npm run android:init` oziroma `npm run ios:init` (za platformo mora biti na voljo njen testni podpisni podatek). To namesti zaklenjene vtičnike, pripravi izvorni projekt in preveri konfiguracijo povratnega naslova. Ponovni `android:sync` ali `ios:sync` znova zavaruje izvorni projekt.

Izvorna projekta uporabljata ločen ID `si.zagorc.kamenzagi.mobile.integration`, nimata dovoljenja za splošno navigacijo in ne omogočata oddaljenega odpravljanja napak v WebViewu. Android sprejme samo naveden HTTPS povratek, iOS pa preveri namensko pravico Associated Domains. Nastavitve za podpis, pripadajoče datoteke na namenskem testnem spletišču in usmeritve testnega Supabase ostanejo za ločen korak. To ni priprava javne izdaje.
