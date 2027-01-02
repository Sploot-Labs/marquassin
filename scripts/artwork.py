"""Prépare les visuels des jeux : python -I scripts/artwork.py <dossier>
Sans dossier, refait seulement les couvertures.

Le dossier contient un sous-dossier par jeu, avec logo.png, fond.jpg ou fond.png
et fiche.json (couleurs, sources). Écrit le pack visuels, et les couleurs de la boîte dans emblem.json, au dossier du jeu.
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

Image.MAX_IMAGE_PIXELS = 80_000_000
racine = Path(__file__).resolve().parent.parent
sortie = racine / 'visuels'
jeux = racine / 'src/lib/domains/games/catalog'
# Les couleurs d'une fiche, et leur nom dans emblem.json.
BOITE = {'sombre': 'dark', 'accent': 'accent', 'fond': 'background'}


def embleme(jeu):
    return json.loads((jeux / jeu / 'emblem.json').read_text('utf8'))


def ecrire(im, nom, maximum):
    """Baisse la qualité jusqu'à tenir dans le poids voulu."""
    for q in (82, 68, 54, 40):
        im.save(sortie / nom, 'WEBP', quality=q, alpha_quality=q, method=4)
        if (sortie / nom).stat().st_size <= maximum:
            return


def couverture(jeu, visuel):
    """La boîte sur l'étagère : l'illustration, un voile, le logo. Lit les images déjà réduites."""
    im = ImageOps.fit(Image.open(sortie / f'{jeu}-fond.webp').convert('RGB'), (400, 300), Image.LANCZOS, centering=(0.5, 0.35))
    if visuel['logo']:
        lo = Image.open(sortie / f'{jeu}-logo.webp').convert('RGBA')
        # Même surface visuelle pour un logo large ou carré.
        r = lo.width / lo.height
        l = min(344, (52000 * r) ** 0.5, 236 * r)
        lo = lo.resize((round(l), round(l / r)), Image.LANCZOS)
        x, y = (400 - lo.width) // 2, (300 - lo.height) // 2
        voile = Image.new('L', im.size, 0)
        voile.paste(200, (x + 14, y + 10, x + lo.width - 14, y + lo.height - 10))
        voile = voile.filter(ImageFilter.GaussianBlur(26))
        im.paste(visuel['sombre'] if visuel['clair'] else '#ffffff', (0, 0), voile)
        im.paste(lo, (x, y), lo)
    ecrire(im, f'{jeu}-couverture.webp', 22_000)


def preparer(dossier):
    jeu = dossier.name
    f = json.loads((dossier / 'fiche.json').read_text('utf8'))
    fond = next((dossier / n for n in ('fond.jpg', 'fond.png') if (dossier / n).exists()), None)
    if not fond:
        return jeu, None, None
    im = ImageOps.exif_transpose(Image.open(fond)).convert('RGB')
    im.thumbnail((2000, 2000))
    grand = im.copy()
    grand.thumbnail((1000, 1000))
    ecrire(grand, f'{jeu}-fond.webp', 70_000)
    cote = min(im.size)
    # Cadre de la vignette, en parts de l'image : gauche, haut, côté.
    if v := f.get('vignette'):
        x, y, cote = v[0] * im.width, v[1] * im.height, v[2] * cote
    else:
        x, y = (im.width - cote) / 2, (im.height - cote) / 3
    cadre = tuple(round(n) for n in (x, y, x + cote, y + cote))
    ecrire(im.crop(cadre).resize((128, 128), Image.LANCZOS), f'{jeu}-vignette.webp', 5_000)

    taille = None
    if (dossier / 'logo.png').exists():
        lo = Image.open(dossier / 'logo.png').convert('RGBA')
        lo.thumbnail((1600, 1600))
        lo = lo.crop(lo.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
        lo.thumbnail((640, 360), Image.LANCZOS)
        ecrire(lo, f'{jeu}-logo.webp', 40_000)
        taille = list(lo.size)
    c = f['couleurs']
    visuel = {'sombre': c['sombre'], 'accent': c['accent'], 'fond': c['fond'], 'logo': taille, 'clair': (f.get('logo') or {}).get('clair', True)}
    # L'application affiche le crédit exigé par une licence, {texte, url}. Un simple texte reste dans les sources.
    if isinstance(f.get('credit'), dict):
        visuel['credit'] = f['credit']
    couverture(jeu, visuel)
    return jeu, visuel, {k: f.get(k) for k in ('edition', 'logo', 'fond', 'style', 'reserve', 'credit') if f.get(k)}


if __name__ == '__main__':
    sortie.mkdir(exist_ok=True)
    p_pack = sortie / 'visuels.json'
    pack = json.loads(p_pack.read_text('utf8')) if p_pack.exists() else {}
    if len(sys.argv) < 2:
        with Pool(6) as pool:
            pool.starmap(couverture, [(j, {**{k: embleme(j)['box'][cle] for k, cle in BOITE.items()}, **v}) for j, v in pack.items()])
        sys.exit()
    p_sources = sortie / 'sources.json'
    sources = json.loads(p_sources.read_text('utf8')) if p_sources.exists() else {}
    dossiers = [d for d in sorted(Path(sys.argv[1]).iterdir()) if d.name[0] != '_' and (d / 'fiche.json').exists()]
    with Pool(6) as pool:
        for jeu, visuel, source in pool.imap(preparer, dossiers):
            if not visuel:
                print(f'{jeu} : sans illustration, ignoré')
                continue
            entree = embleme(jeu)
            entree['box'] = {cle: visuel[k] for k, cle in BOITE.items()}
            pack[jeu] = {k: v for k, v in visuel.items() if k not in BOITE}
            sources[jeu] = source
            (jeux / jeu / 'emblem.json').write_text(json.dumps(entree, ensure_ascii=False, indent='\t') + '\n', 'utf8', newline='\n')
    p_pack.write_text('{\n' + ',\n'.join(f'\t{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in pack.items()) + '\n}\n', 'utf8', newline='\n')
    p_sources.write_text(json.dumps(sources, ensure_ascii=False, indent='\t') + '\n', 'utf8', newline='\n')
    print(f"{len(sources)} jeux, {sum(p.stat().st_size for p in sortie.glob('*.webp')) // 1024} Ko")
