import { callApi } from '#lib/shared/api.ts';
import type { PhotoSheet } from '../model/photo-reading.ts';

/** Beyond this, the model shrinks the image itself: sending it would take longer for nothing. */
export const MAX_SIDE = 2576;

const photoSheets = import.meta.glob<PhotoSheet>('../../games/catalog/*/photo.json', { import: 'default' });
const pathOf = (game: string) => `../../games/catalog/${game}/photo.json`;
export const hasPhotoSheet = (game: string): boolean => Object.hasOwn(photoSheets, pathOf(game));
export async function loadPhotoSheet(game: string): Promise<PhotoSheet | null> {
	return hasPhotoSheet(game) ? await photoSheets[pathOf(game)]!() : null;
}

export function dimensions(l: number, h: number, max = MAX_SIDE): { l: number; h: number } {
	const r = Math.min(1, max / Math.max(l, h));
	return { l: Math.max(1, Math.round(l * r)), h: Math.max(1, Math.round(h * r)) };
}

/**
 * Shrinks the photo and returns it as base64 JPEG, without a prefix. Drawing the image again
 * also removes the location and the other details of the device.
 */
export async function prepareImage(file: Blob): Promise<string> {
	try {
		const image = await createImageBitmap(file);
		const { l, h } = dimensions(image.width, image.height);
		const canvas = document.createElement('canvas');
		canvas.width = l;
		canvas.height = h;
		canvas.getContext('2d')!.drawImage(image, 0, 0, l, h);
		image.close();
		const [header, data] = canvas.toDataURL('image/jpeg', 0.85).split(',');
		if (header !== 'data:image/jpeg;base64' || !data) throw new Error('JPEG impossible');
		return data;
	} catch (e) {
		throw new Error("Cette image ne s'ouvre pas ici. Essayez une photo au format JPEG.", { cause: e });
	}
}

/**
 * Games this account can read from a photo, with the version of their sheet. Without a network
 * or an answer, there is none: entering by hand is enough.
 */
export const loadPhotoGames = (): Promise<Record<string, number>> =>
	callApi<{ photos?: Record<string, number> | null }>('GET', '/moi').then(
		(d) => d.photos ?? {},
		() => ({})
	);
