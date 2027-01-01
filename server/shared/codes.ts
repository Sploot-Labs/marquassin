import { createHash, randomBytes } from 'node:crypto';

export const hash = (s: string): string => createHash('sha256').update(s).digest('hex');
export const newId = (): string => randomBytes(16).toString('hex');

/* Without I, L, O or U: a code is copied by hand without mistakes. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = (length: number): string => Array.from(randomBytes(length), (byte) => ALPHABET[byte % 32]).join('');
export const normalizeCode = (code: string): string =>
	code.toUpperCase().replace(/[^0-9A-Z]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
/** ABCD-EFGH-JKMN, easier to read and to dictate. */
export const groupByFour = (code: string): string => code.match(/.{4}/g)!.join('-');
