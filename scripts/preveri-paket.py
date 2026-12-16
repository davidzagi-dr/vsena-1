"""Lokalno preverjanje prenesenega ZIP brez izvajanja aplikacije."""
import argparse
import hashlib
import io
import plistlib
import re
import zipfile


def preveri_ios(ime, vsebina):
    simulator = ime == 'simulator.zip'
    mapa = 'App.app/' if simulator else 'kamenZAGI-test.xcarchive/Products/Applications/App.app/'
    with zipfile.ZipFile(io.BytesIO(vsebina)) as paket:
        info = plistlib.loads(paket.read(mapa + 'Info.plist'))
        if info.get('CFBundleIdentifier') != 'si.zagorc.kamenzagi.mobile.preview':
            raise ValueError('Napačen identifikator paketa iOS.')
        if info.get('DTPlatformName') != ('iphonesimulator' if simulator else 'iphoneos'):
            raise ValueError('Napačna ciljna naprava iOS.')
        html = paket.read(mapa + 'public/index.html')
        if b'const mobileOfflinePreview=true;' not in html or b"connect-src 'self';" not in html:
            raise ValueError('Manjka izolacija iOS.')
        if b'ios-simulator-fixture.js' in html or any(n.endswith('ios-simulator-fixture.js') for n in paket.namelist()):
            raise ValueError('Paket vsebuje preizkusno skripto.')


def preveri(datoteka, vir, kontrolna):
    with open(datoteka, 'rb') as tok:
        if hashlib.file_digest(tok, 'sha256').hexdigest() != kontrolna.removeprefix('sha256:'):
            raise ValueError('Kontrolna vsota ZIP se ne ujema z GitHub Actions.')
        tok.seek(0)
        with zipfile.ZipFile(tok) as paket:
            imena = paket.namelist()
            if len(imena) != len(set(imena)):
                raise ValueError('Podvojena imena v paketu.')
            if 'installer-source.txt' in imena:
                izvor, vsote = 'installer-source.txt', 'installer.sha256'
                pricakovano = {n for n in imena if n.endswith('.exe')}
                if len(pricakovano) != 1:
                    raise ValueError('Paket mora vsebovati en EXE.')
            elif 'kamenZAGI-Android-source.txt' in imena:
                izvor, vsote = 'kamenZAGI-Android-source.txt', 'kamenZAGI-Android-test.apk.sha256'
                pricakovano = {'kamenZAGI-Android-test.apk'}
            else:
                izvor, vsote = 'source.txt', 'SHA256SUMS'
                pricakovano = {'simulator.zip', 'iphone-arm64.zip'}
            if not re.fullmatch('[a-f0-9]{40}', vir) or paket.read(izvor).decode().strip() != vir:
                raise ValueError('Izvorni commit se ne ujema.')
            if set(imena) != pricakovano | {izvor, vsote}:
                raise ValueError('Nepričakovana vsebina paketa.')
            for vrstica in paket.read(vsote).decode().splitlines():
                sha, ime = vrstica.split('  ', 1)
                if ime not in pricakovano or '/' in ime or chr(92) in ime:
                    raise ValueError('Nepričakovano ime datoteke.')
                pricakovano.remove(ime)
                with paket.open(ime) as tok_datoteke:
                    if hashlib.file_digest(tok_datoteke, 'sha256').hexdigest() != sha:
                        raise ValueError('Napačna kontrolna vsota datoteke.')
                if ime.endswith('.zip'):
                    preveri_ios(ime, paket.read(ime))
                print(sha, ime)
            if pricakovano:
                raise ValueError('Manjkajo kontrolne vsote.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip', help='Preneseni artefakt GitHub Actions')
    parser.add_argument('vir', help='Celotni izvorni SHA gradnje')
    parser.add_argument('kontrolna', help='SHA-256 artefakta iz GitHub Actions')
    args = parser.parse_args()
    preveri(args.zip, args.vir, args.kontrolna)
