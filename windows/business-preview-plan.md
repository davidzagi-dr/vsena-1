# Lokalni poslovni vmesnik

Pregled index.html: lokalni paket mora vključiti index.html, iskanje.js, obvestila.js, kamen.webmanifest in logo kam.jpg (že navedeni v extraResources). Dve zunanji skripti trenutno preprečujeta zanesljiv offline zagon: qrcode-generator 1.4.4 (cdnjs) in @supabase/supabase-js@2 (jsDelivr).

Pred omogočanjem poslovnega vmesnika v Electronu:
- Lokalno zapakirati obe knjižnici z zaklenjenimi različicami in preveriti delovanje brez omrežja.
- Ločiti razvojni profil od produkcijskih prijav in podatkov; uporabiti sintetične podatke.
- Vključiti šifrirano shrambo in trajno vrsto priponk v dejanski poslovni vmesnik.
- Preveriti zagon, račune, ponudbe, projekte, fotografije, ponovni zagon in konfliktno sinhronizacijo.

Trenutno Electron namerno odpira samo offline-demo.html. Prisotnost business-preview v namestitvenem paketu še ne pomeni delujočega offline poslovnega programa. Produkcijski index.html ni spremenjen.
