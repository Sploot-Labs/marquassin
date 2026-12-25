"""Prépare les visuels des jeux : python -I outils/visuels.py <dossier>

Le dossier contient un sous-dossier par jeu, avec logo.png, fond.jpg ou fond.png
et fiche.json (couleurs, sources). Écrit src/visuels et complète univers.json.
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 80_000_000
racine = Path(__file__).resolve().parent.parent
sortie = racine / 'src/visuels'


def ecrire(im, nom, maximum):
    """Baisse la qualité jusqu'à tenir dans le poids voulu."""
    for q in (82, 68, 54, 40):
        im.save(sortie / nom, 'WEBP', quality=q, alpha_quality=q, method=4)
        if (sortie / nom).stat().st_size <= maximum:
            return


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
    if f.get('credit'):
        visuel['credit'] = f['credit']
    return jeu, visuel, {k: f.get(k) for k in ('edition', 'logo', 'fond', 'style', 'reserve') if f.get(k)}


if __name__ == '__main__':
    sortie.mkdir(exist_ok=True)
    chemin = racine / 'src/lib/univers.json'
    univers = json.loads(chemin.read_text('utf8'))
    p_sources = sortie / 'sources.json'
    sources = json.loads(p_sources.read_text('utf8')) if p_sources.exists() else {}
    dossiers = [d for d in sorted(Path(sys.argv[1]).iterdir()) if d.name[0] != '_' and (d / 'fiche.json').exists()]
    with Pool(6) as pool:
        for jeu, visuel, source in pool.imap(preparer, dossiers):
            if not visuel:
                print(f'{jeu} : sans illustration, ignoré')
                continue
            entree = univers.setdefault(jeu, {'ardoise': '#23363d', 'accent': '#d59a5a', 'plein': '', 'trait': ''})
            entree['visuel'] = visuel
            sources[jeu] = source
    chemin.write_text('{\n' + ',\n'.join(f'\t{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in univers.items()) + '\n}\n', 'utf8', newline='\n')
    p_sources.write_text(json.dumps(sources, ensure_ascii=False, indent='\t') + '\n', 'utf8', newline='\n')
    print(f"{len(sources)} jeux, {sum(p.stat().st_size for p in sortie.glob('*.webp')) // 1024} Ko")
