export interface ApiRequest {
	method: string;
	/** Path after /api, for example /sync. */
	path: string;
	body?: unknown;
	session?: string;
	/** Origin header. */
	origin?: string;
	ip: string;
	/** Set when the request comes from the site before the English names. */
	client?: 'old';
}
export interface ApiResponse {
	status: number;
	body: unknown;
	/** New session, or `null` to erase it. */
	session?: string | null;
}

/*
 * A route returns the body of its answer. To open or close a session as well,
 * it returns `{ session, body }`.
 */

/** By method and path, for example `POST /sign-in`. */
export type PublicRoutes = Record<string, (r: ApiRequest) => unknown>;
export type PrivateRoute = [
	method: string,
	path: RegExp,
	handle: (r: ApiRequest, account: string, params: string[]) => unknown
];
