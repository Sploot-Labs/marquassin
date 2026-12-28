import { describe, expect, it } from 'vitest';
import { catalogue } from '../../src/lib/jeux/catalogue.ts';
import { videoOf } from '../../src/lib/domains/games/model/video.ts';
import videos from '../../src/lib/videos.json';

describe('vidéo des règles', () => {
	it('sans vidéo choisie, cherche les règles sur YouTube', () => {
		const v = videoOf({ id: 'carcassonne', nom: 'Carcassonne' }, {})!;
		expect(v.selected).toBe(false);
		const url = new URL(v.url);
		expect(url.origin + url.pathname).toBe('https://www.youtube.com/results');
		expect(url.searchParams.get('search_query')).toBe('règles du jeu de société Carcassonne');
	});
	it('ouvre la vidéo choisie quand il y en a une', () => {
		expect(videoOf({ id: 'carcassonne', nom: 'Carcassonne' }, { carcassonne: 'abcdefghi_-' })).toEqual({
			url: 'https://www.youtube.com/watch?v=abcdefghi_-',
			selected: true
		});
	});
	it('garde entier un nom qui contient des signes réservés', () => {
		const v = videoOf({ id: 'carcassonne', nom: 'Toi & moi #2' }, {})!;
		expect(new URL(v.url).searchParams.get('search_query')).toContain('Toi & moi #2');
	});
	it.each(['feuille-libre', 'feuille-libre-bas', 'feuille-libre-equipes', 'une-feuille-a-moi', 'constructor'])(
		'ne propose rien pour %s',
		(id) => expect(videoOf({ id, nom: 'Peu importe' }, {})).toBeNull()
	);
	it('les vidéos choisies visent un jeu fourni et un identifiant valide', () => {
		for (const [jeu, video] of Object.entries(videos)) {
			expect(catalogue.some((j) => j.id === jeu), jeu).toBe(true);
			expect(video, jeu).toMatch(/^[\w-]{11}$/);
		}
	});
});
