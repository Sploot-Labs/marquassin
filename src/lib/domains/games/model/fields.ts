import { formatNumber } from '#lib/shared/model/text.ts';
import type { Field, Round, Sheet, Value } from './sheet.ts';

/** An « interne-... » computation counts in the score without being shown: an older sheet stays readable. */
export const isShown = (c: { id: string }): boolean => !c.id.startsWith('interne-');

/** Numeric value of a cell. `null` means empty, never zero. */
export function fieldValue(field: Field, value: Value | null | undefined): number | null {
	if (field.type === 'case') return value === true ? field.points : 0;
	if (value === null || value === undefined) return null;
	if (field.type === 'cases')
		return Array.isArray(value) ? value.reduce((a, b) => a + b, 0) : null;
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function hasFinalRound(sheet: Sheet): boolean {
	return sheet.champs.some((c) => c.portee === 'partie');
}

export function fieldsOf(sheet: Sheet, round: Round): Field[] {
	return sheet.champs.filter((c) => (c.portee === 'partie') === (round === 'F'));
}

export function roundName(sheet: Sheet, round: Round): string {
	if (round === 'F') return 'Fin de partie';
	return `${sheet.nomManche ?? 'Manche'} ${round + 1}`;
}

export function formatValue(field: Field, v: Value | null): string {
	if (field.type === 'case') return v === true ? 'Oui' : 'Non';
	if (v === null) return '';
	if (Array.isArray(v)) return v.length ? [...v].sort((a, b) => a - b).join(', ') : '0';
	return typeof v === 'number' ? formatNumber(v) : '';
}

/** Remark on an unexpected value, without preventing it from being saved. Empty if all is well. */
export function limitNotice(c: Field, v: Value | null): string {
	if ((c.type !== 'nombre' && c.type !== 'compteur') || typeof v !== 'number') return '';
	if (c.type === 'compteur' && c.valeurs)
		return c.valeurs.includes(v) ? '' : `Inhabituel : ${formatNumber(v)} ne fait pas partie des valeurs prévues.`;
	if (c.min !== undefined && v < c.min) return `Inhabituel : le minimum est ${formatNumber(c.min)}.`;
	if (c.max !== undefined && v > c.max) return `Inhabituel : le maximum est ${formatNumber(c.max)}.`;
	return '';
}
