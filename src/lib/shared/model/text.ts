export const sameName = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
export const formatDate = (t: number) => dateFormat.format(t);

const numberFormat = new Intl.NumberFormat('fr-FR');
/** French number, with a real minus sign. */
export function formatNumber(n: number): string {
	return numberFormat.format(n).replace('-', '\u2212');
}

export function joinNames(names: string[]): string {
	return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}
