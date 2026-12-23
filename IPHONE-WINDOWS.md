# iPhone iz Windows brez lastnega Maca

Za uporabo danes v Safariju odpri https://davidzagi-dr.github.io/vsena-1/ in izberi Deli → Dodaj na domači zaslon → Odpri kot spletno aplikacijo. Na Androidu uporabi Chrome → ⋮ → Dodaj na začetni zaslon. Poslovna različica uporablja dejanske podatke. Stari kamenZAGI TEST je izoliran.

## Samostojna različica

V brskalniku na Windows lahko po lastni izbiri uporabiš Codemagic. Pred povezavo preveri stroške gradnje in dovoljenja. Dostop omeji na davidzagi-dr/vsena-1. Izberi vejo windows-development in datoteko codemagic.yaml. Povezava pomeni dostop zunanje storitve do kode. Postopka se zaženeta ročno.

1. Za preverjanje izberi iphone-check. Ne potrebuje podpisnih ključev. Rezultat je preverjanje arhiva brez namestitve.
2. Za TestFlight potrebuješ aktivno članstvo Apple Developer Program in pravice za aplikacijo. V Apple Developer registriraj App ID si.zagorc.kamenzagi.poslovanje. V App Store Connect ustvari aplikacijo za ta ID.
3. V Codemagic nastavi povezavo App Store Connect z imenom kamenZAGI in omeji dostop na zaupanja vredne uporabnike. V nastavitvah podpisovanja pripravi certifikat Apple Distribution in ujemajoči se profil App Store za ta ID. Uporabi zaščiteni vmesnik ponudnika. Ključev, gesel in certifikatov ne pošiljaj v klepet in ne shranjuj v Git.
4. Preveri vsebino izbrane veje in številko gradnje v Codemagic. BUILD_NUMBER mora biti višja od že uporabljene številke za to različico. Šele ko želiš poslati gradnjo Applu, ročno zaženi iphone-upload. Ta postopek prenese podpisani IPA v App Store Connect. Ne izvede javne objave ali samodejnega povabila.
5. Po obdelavi preveri morebitna vprašanja v App Store Connect. V zavihku TestFlight izberi gradnjo in dodaj notranjega preizkuševalca z ustreznim dostopom. Na iPhonu odpri povabilo v TestFlightu.

Prvi zagon in preverjanje Gmaila sta opisana v iphone/NAVODILA.md. Podpis, dejanski prenos, Gmail in delovanje brez povezave zahtevajo ločen preizkus.

- https://developer.apple.com/programs/
- https://docs.codemagic.io/yaml-quick-start/building-a-native-ios-app/
- https://appstoreconnect.apple.com/
