# Namizne posodobitve: meja zaupanja

Razvojni preverjevalnik ne namešča posodobitev in v aplikaciji trenutno ni vklopljen. Ne dodajaj preskusnih ključev v pravi paket in ne nalagaj EXE na distribucijski strežnik brez potrditve.

## Podpisani opis prenosa

- Izdajni sistem pripravi JSON z natanko `schema, project, channel, arch, version, issuedAt, expires, path, size, sha256`. Čas je v milisekundah UTC; veljavnost največ 14 dni. Projekti, arhitekture in kanala (`development`, `stable`) se ne mešajo.
- Podpis Ed25519 pokriva dobesedne bajte predpone `kamenZAGI desktop update manifest v1\n` in nato dobesedne UTF-8 bajte opisa. Ovojnica vsebuje samo ID ključa, opis in podpis; slednja sta Base64URL brez polnila. SHA-256 in natančna velikost v opisu sta za dokončno podpisan EXE.
- V aplikaciji so lahko samo javni ključi in vnaprej določena domena HTTPS. Zasebni ključi ostanejo zunaj GitHuba in aplikacije. Javna ključa razvojnega in produkcijskega kanala naj bosta ločena. Pred menjavo zaupanja vreden paket pripne novi javni ključ, šele nato izdaja preide na novega. Distribucijski proces mora obnoviti kratkoživi opis, tudi če binarij ostane isti.
- Za preverjanje se ne uporabljajo preusmeritve ali domene iz opisa. Paket se prenese v novo začasno mapo; če se velikost ali zgoščevanje ne ujema, se odstrani. Aplikacija tik pred namestitvijo ponovno preveri datoteko.

## Kaj mora ostati zaprto do preizkusa

1. Posodobitev je ločen glavni proces, ne splošno dovoljenje rendererju za zagon programov. Prenos je tih, vendar odlog namestitve in napake ne prekinjajo dela.
2. Pred namestitvijo potrdi šifrirani zapis čakajočih sprememb, priponk in konfliktov. Če shranjevanje ne uspe, se program ne zapre in namestitev ne steče. Namestitvi ne dovoli odstranjevanja uporabniškega profila.
3. Na Windows ločeno preveri Authenticode založnika in verigo zaupanja. Podpis manifesta ne nadomesti OS podpisa EXE. Samodejni zagon ostane onemogočen, dokler ni varna tudi namestitev.
4. Izolirani Windows CI mora preizkusiti dejansko prejšnjo in novo različico: profil, prijavo, lokalne spremembe brez povezave, izpad sredi prenosa, poškodovan paket, neuspešno namestitev, ponovni zagon in obnovitev. Za znano dobro obnovitveno različico pripravi ločen potrjen postopek; ne prebijaj zaščite proti samodejni namestitvi starejših različic.
