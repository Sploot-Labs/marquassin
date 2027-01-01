import { expect, test } from 'vitest';
import { dimensions, hasPhotoSheet, loadPhotoSheet } from '../../src/lib/domains/match/services/photo.ts';

test('réduit le grand côté à 2576 pixels, sans jamais agrandir', () => {
	expect(dimensions(4032, 3024)).toEqual({ l: 2576, h: 1932 });
	expect(dimensions(3024, 4032)).toEqual({ l: 1932, h: 2576 });
	expect(dimensions(800, 600)).toEqual({ l: 800, h: 600 });
	expect(dimensions(10000, 1)).toEqual({ l: 2576, h: 1 });
});
test('connaît les jeux qui ont une fiche', async () => {
	expect(hasPhotoSheet('pixies')).toBe(true);
	expect(hasPhotoSheet('uno')).toBe(false);
	expect((await loadPhotoSheet('pixies'))?.instruction).toContain('9 emplacements');
	expect(await loadPhotoSheet('uno')).toBeNull();
});
