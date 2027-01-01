import { describe, expect, it } from 'vitest';
import { videoOf } from '../../src/lib/domains/games/model/video.ts';
import { readGames } from '../../scripts/games.ts';

describe('vidéo des règles', () => {
	it('sans vidéo choisie, cherche les règles sur YouTube', () => {
		const v = videoOf({ id: 'carcassonne', name: 'Carcassonne' })!;
		expect(v.selected).toBe(false);
		const url = new URL(v.url);
		expect(url.origin + url.pathname).toBe('https://www.youtube.com/results');
		expect(url.searchParams.get('search_query')).toBe('règles du jeu de société Carcassonne');
	});
	it('ouvre la vidéo choisie quand il y en a une', () => {
		expect(videoOf({ id: 'carcassonne', name: 'Carcassonne' }, 'abcdefghi_-')).toEqual({
			url: 'https://www.youtube.com/watch?v=abcdefghi_-',
			selected: true
		});
	});
	it('garde entier un nom qui contient des signes réservés', () => {
		const v = videoOf({ id: 'carcassonne', name: 'Toi & moi #2' })!;
		expect(new URL(v.url).searchParams.get('search_query')).toContain('Toi & moi #2');
	});
	it.each(['feuille-libre', 'feuille-libre-bas', 'feuille-libre-equipes', 'une-feuille-a-moi', 'constructor'])(
		'ne propose rien pour %s',
		(id) => expect(videoOf({ id, name: 'Peu importe' }, 'abcdefghi_-')).toBeNull()
	);
	it('les vidéos choisies ont un identifiant valide', () => {
		const choisies = readGames().filter((g) => g.look?.video);
		expect(choisies.length).toBeGreaterThan(80);
		for (const { id, look } of choisies) expect(look!.video, id).toMatch(/^[\w-]{11}$/);
	});
});
