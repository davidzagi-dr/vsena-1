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
