# Testna namestitev kamenZAGI

## Windows

Prenesi preverjeni EXE iz postopka »Windows development installer«, artefakt `kamenzagi-development-installer`. GitHub zapakira EXE v ZIP. ZIP najprej razširi. Običajni dvojni klik namesti **kamenZAGI razvoj**. Paket je nepodpisan. Če ga pravila računalnika blokirajo, naj namestitev preveri skrbnik.

Ob prvem zagonu se odpre **Odkleni testno shrambo**. Izberi lokalno geslo in ga varno shrani. Dodaj izmišljeno stranko ter projekt, zapri aplikacijo in z istim geslom preveri zapis. Za ponovno namestitev uporabi isti uporabniški profil Windows. Vsak računalnik ima v tej različici svojo zbirko izmišljenih podatkov.

## Android

Za telefon izberi artefakt `kamenzagi-android-phone-preview`. Razširi ZIP, prenesi APK na telefon in ga odpri. Če Android vpraša, začasno dovoli namestitev aplikacij iz izbranega upravitelja datotek. Po namestitvi lahko to dovoljenje izključiš. Testni paket deluje brez poslovnega računa.

Razvojni paket je podpisan s ključem trenutne gradnje. Android zavrne nadgradnjo z drugačnim podpisom. Če imaš že nameščen testni paket s podatki, ga ohrani. Za ponovljive terenske nadgradnje bo treba uporabiti trajni, zasebno hranjeni testni podpis.

## iPhone in TestFlight

1. Za podpis mora biti na voljo ekipa z aktivnim članstvom Apple Developer Program in pravico za ustvarjanje aplikacije ter nalaganje gradenj v App Store Connect. Lastnik naj razvojni ekipi dodeli ustrezno vlogo neposredno pri Applu.
2. V veji `windows-development` na Macu z Xcode namesti zaklenjene odvisnosti z `npm ci --prefix windows --ignore-scripts` in `npm ci --prefix mobile`. Izvedi `npm run ios:init --prefix mobile`. Pri že pripravljenem projektu uporabi `npm run ios:sync --prefix mobile`.
3. Odpri `mobile/ios/App/App.xcodeproj`. Pri cilju **App → Signing & Capabilities** izberi svojo ekipo. Registriraj identifikator `si.zagorc.kamenzagi.mobile.preview` pri tej ekipi in z njim ustvari zapis aplikacije v App Store Connect. Če je identifikator že zaseden, je treba najprej uskladiti identifikator predogleda v konfiguraciji in preizkusih.
4. Izberi cilj **Any iOS Device**, nastavi novo številko gradnje in izvedi **Product → Archive**. V **Organizer → Archives → Distribute App** izberi interno distribucijo TestFlight in naloži podpisano gradnjo.
5. Ko Apple obdela gradnjo, jo v **App Store Connect → TestFlight** dodaj interni skupini. Povabljeni uporabnik z dostopom do aplikacije na iPhonu odpre povabilo v aplikaciji TestFlight in izbere **Install**.

CI pred preizkusom simulatorja posebej prevede izvorno kodo za fizični iPhone brez podpisa in preveri arhitekturo, identifikator ter odsotnost simulatorjske testne kode. App Store Connect potrebuje gradnjo, ki jo podpiše izbrana ekipa.

[Apple – arhiviranje in distribucija](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases) · [Apple – interni preizkuševalci](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)

## Prehod na poslovne podatke

1. V ločenem okolju preveri Google prijavo z dvema odobrenima računoma, zavrnitev neodobrenega uporabnika, ločena nabiralnika, skupni projekt in obnovo Drive kopije v prazno zbirko. Pošiljanje strankam med temi preizkusi ostane izključeno.
2. Pred prehodom zabeleži prejšnjo preverjeno različico, zadnjo uspešno kopijo in rezultat vaje obnove. Za številčenje računov uporabi postopek iz `docs/invoice-numbering-rollout.md`. Preveri združljivost lokalne shrambe s prejšnjo različico in ohranitev čakajočih sprememb.
3. Po odobritvi lastnika uporabi podpisane poslovne pakete in najprej preveri eno napravo. Preveri odklep, odpiranje obstoječega projekta, stanje sinhronizacije in številke izdanih računov. Ob napaki ustavi širjenje, zavaruj lokalne čakajoče spremembe in uporabi preverjeno združljivo prejšnjo različico. Obnovitev poslovne zbirke je ločena odločitev lastnika.

## Trajni podpis za nadgradnje testnega Androida

Enkrat ustvari **namenski testni** ključ na lastnem računalniku z JDK. V terminalu izvedi spodnji ukaz in geslo vnesi v interaktivni poziv. Datoteko in njeno zaščiteno varnostno kopijo hrani zunaj repozitorija.

```sh
keytool -genkeypair -storetype PKCS12 -keystore kamenzagi-test.p12 -alias kamenzagi-test -keyalg RSA -keysize 3072 -validity 10000
keytool -list -v -keystore kamenzagi-test.p12 -alias kamenzagi-test
```

V GitHub Settings → Environments ustvari okolje `android-test-signing` in ga omeji na `windows-development`. Dodaj okoljski skrivnosti `KAMENZAGI_TEST_KEYSTORE_B64` (base64 celotnega PKCS12) in `KAMENZAGI_TEST_STORE_PASS`. V okoljsko spremenljivko `KAMENZAGI_TEST_CERT_SHA256` zapiši javni SHA-256 prstni odtis certifikata iz izpisa keytool. Nazadnje pod Settings → Secrets and variables → Actions → Variables nastavi repozitorijsko spremenljivko `KAMENZAGI_SIGN_TEST_PHONE=true`. Vrednosti ključa in gesla vnesi neposredno pri ponudniku. Preglej, kdo lahko spreminja razvojno vejo in podpisno okolje.

Na telefonu za večkratne nadgradnje izberi vedno artefakt **kamenzagi-android-test-upgrade**. Skrivnosti so dostopne le ločenemu podpisnemu opravilu po uspešnih mobilnih testih. Preveri identiteto paketa, številko gradnje in prstni odtis certifikata. Številka nove gradnje narašča z mobilnim CI. Ob napačnem ali manjkajočem ključu trajno podpisani artefakt ne nastane. Prejšnji začasno podpisani APK ima drug certifikat. Če že vsebuje podatke, ga ohrani; neposredna nadgradnja z novim podpisom na isti napravi ni mogoča.

## Preverjanje prenosa in zagon na simulatorju

V GitHub Actions odpri izbrani uspešen postopek. Preveri vejo windows-development in izvorni SHA. Za Windows izberi postopek iz datoteke windows-installer-development.yml. Prenesi celoten ZIP artefakta in pri artefaktu preberi SHA-256 za ZIP. S Python 3.11 ali novejšim v korenu repozitorija izvedi spodnji ukaz, kjer zadnja dva argumenta zamenjaš s podatkoma iz GitHuba.

```sh
python scripts/preveri-paket.py paket.zip IZVORNI_SHA KONTROLNA_VSOTA_ZIP
```

Skripta pred razširjanjem preveri zunanjo kontrolno vsoto, zapis izvora in notranje vsote. Ob neujemanju paket zavrzi in preveri izvor prenosa. Kontrolna vsota sama ne potrjuje digitalnega podpisa založnika.

Za iOS razširi zunanji paket kamenzagi-ios-preview. Na Macu z Xcode odpri Simulator in zaženi en iPhone. V mapi s simulator.zip izvedi naslednje ukaze. Izberi prazno ciljno mapo.

```sh
ditto -x -k simulator.zip KamenSimulator
xcrun simctl install booted KamenSimulator/App.app
xcrun simctl launch booted si.zagorc.kamenzagi.mobile.preview
```

iphone-arm64.zip vsebuje nepodpisani arhiv za napravo. Za pregled ga razširi z orodjem ditto in odpri .xcarchive v Xcode. Za TestFlight uporabi zgornje korake z izbrano ekipo in podpisano gradnjo iz istega izvornega commita.
