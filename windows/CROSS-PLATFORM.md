# kamenZAGI – skupna aplikacija

Ciljne naprave: iPhone, Android in Windows. Obstoječa spletna aplikacija ostane podprta. Predlagana skupna spletna koda, Capacitor za mobilni platformi in Electron za Windows; izbira se potrdi po tehničnem preizkusu.

Vse tri platforme: lokalni paket aplikacije, varen dostop po predhodni spletni prijavi, lokalni podatki ločeni po uporabniku, trajna vrsta sprememb in priponk, samodejna sinhronizacija ob povezavi in ob ponovnem odprtju aplikacije, zaznavanje konfliktov z obstoječim revision/CAS protokolom. Brez tihe izgube podatkov. Sinhronizacija v ozadju je odvisna od OS; na iOS ni zagotovljena ob zaprti aplikaciji.

Offline: stranke, projekti, mere, osnutki ponudb in računov, koledar, lokalne priponke. Dokončno številčenje računov, Gmail in banka zahtevajo internet. Testirati z dvema uporabnikoma, prekinitvijo povezave, ponovnim zagonom in sočasnimi spremembami. Ne spreminjati produkcijskih podatkov pri testiranju.

Namestitev: Windows podpisan namestitveni program in posodobitve; Android podpisan APK ali Play distribucija; iOS PWA ali podpisana native distribucija (Apple zahteve). Odločitev o distribuciji in stroških pred nakupom ali objavo. Trenutno gre za specifikacijo, ne dokončano funkcionalnost.
