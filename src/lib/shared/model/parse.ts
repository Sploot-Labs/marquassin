import * as v from 'valibot';

export { isObject, type Raw } from './raw.ts';

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

export function parse<T>(schema: v.GenericSchema<unknown, unknown>, data: unknown): ParseResult<T> {
	try {
		const r = v.safeParse(schema, data, { abortEarly: true });
		if (r.success) return { ok: true, value: r.output as T };
		const path = v.getDotPath(r.issues[0]);
		return { ok: false, message: `${path ? `${path} : ` : ''}${r.issues[0].message}` };
	} catch {
		/* Extreme nesting exhausts the stack: the data is refused. */
		return { ok: false, message: 'Structure trop profonde.' };
	}
}
