import { expect, it } from 'vitest';
import { catalogue } from '../../src/lib/generated/catalogue.ts';
import { search } from '../../src/lib/domains/games/model/search.ts';

const noms = (q: string) => search(catalogue, q).map((j) => j.name);

it.each([
	['uno', 'UNO'],
	['yams', 'Yahtzee'],
	['pixis', 'Pixies'],
	['sky joe', 'Skyjo'],
	['catane', 'Catan'],
	['rami', 'Rami'],
	['tarot', 'Tarot'],
	['carcasonne', 'Carcassonne'],
	['aventurier', 'Les Aventuriers du Rail Europe'],
	['loup garou', 'Loup-Garou pour une nuit']
])('« %s » donne d’abord %s', (q, nom) => expect(noms(q)[0]).toBe(nom));

it('sans recherche, garde tout dans l’ordre', () => expect(search(catalogue, '  ')).toEqual(catalogue));
it('garde les autres jeux trouvés après le plus proche', () => expect(noms('wonders')).toEqual(expect.arrayContaining(['7 Wonders (édition 2020)', '7 Wonders Architects', '7 Wonders Duel', 'World Wonders'])));
it.each(['backgammon', 'mikado', 'pictionary', 'trivial'])('ne propose rien d’approchant pour un jeu absent : %s', (q) => expect(noms(q)).toEqual([]));
it('un nom approchant écarte les éditeurs approchants', () => expect(noms('pixis')).toEqual(['Pixies']));
