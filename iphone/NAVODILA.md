# kamenZAGI za iPhone

Različica 1.0.0 uporablja identifikator `si.zagorc.kamenzagi.poslovanje`. Paket vsebuje projekt za Mac. ZIP se ne namesti na iPhone.

## En telefon prek kabla

1. Na Macu odpri KamenZAGI.xcodeproj v Xcode 26 ali novejšem. V Xcode → Settings → Accounts dodaj svoj Apple račun.
2. V projektu izberi target KamenZAGI → Signing & Capabilities. Pusti vključeno Automatically manage signing in izberi svojo ekipo. Za osebni preizkus izberi Personal Team, če je na voljo.
3. Poveži iPhone, potrdi zaupanje in po potrebi vklopi Developer Mode. Izberi iPhone kot cilj in pritisni Run. Pri osebni ekipi moraš namestitev občasno obnoviti.

## TestFlight

1. Potrebuješ članstvo Apple Developer Program in pravico do nalaganja gradnje. V App Store Connect pripravi zapis aplikacije z enakim identifikatorjem.
2. V Xcode izberi ustrezno ekipo, za cilj izberi Any iOS Device (arm64) in zvišaj Build, če je bila številka že uporabljena. Izberi Product → Archive.
3. V Organizerju izberi Validate App. Ob uspehu izberi Distribute App → App Store Connect → Upload. Po obdelavi v TestFlightu dodaj preizkuševalce. Pred morebitno zunanjo distribucijo izpolni zahteve Apple.
4. Odpri povabilo v aplikaciji TestFlight na iPhonu.

Arhiv lahko izdelaš tudi v Terminalu iz mape projekta z ukazom `bash archive.sh --sign TEAM_ID`. TEAM_ID nadomesti z identifikatorjem svoje ekipe. Ukaz uporablja račun v Xcode, preveri podpis in ne naloži gradnje. Za preverjanje brez podpisa uporabi `bash archive.sh --verify`.

## Prvi zagon

Na iPhonu nastavi kodo za odklepanje in vklopi internet. Po odklepanju se prijavi z e-poštnim naslovom in geslom za kamenZAGI. Uporablja se prava poslovna baza. Povezavo Google po potrebi najprej odobri v Safariju z istim računom. Ne deli gesla ali podpisnih ključev.

Najprej preveri odpiranje obstoječega projekta, stanje Gmaila in vrnitev v aplikacijo po zaklepu. Pred delom brez povezave preveri zagon v letalskem načinu. Prikaz in pošiljanje pošte zahtevata internet.
