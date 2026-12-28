export function newId(): string {
	/* randomUUID requires HTTPS; getRandomValues also works on a local network. */
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (o) => o.toString(16).padStart(2, '0')).join('');
}
