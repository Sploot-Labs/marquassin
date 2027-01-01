/** Apart from `parse.ts`, which brings the validation library: this is in every page. */
/** An object not checked yet. */
export type Raw = Record<string, unknown>;

export const isObject = (d: unknown): d is Raw =>
	typeof d === 'object' && d !== null && !Array.isArray(d);
