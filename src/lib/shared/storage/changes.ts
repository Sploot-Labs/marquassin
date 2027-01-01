import type { DocumentType } from '../documents/types.ts';

/** Tells when a document changes, in this tab, in another one or through the network. */
export function onDocumentChange(f: (type: DocumentType, id: string) => void): () => void {
	if (typeof BroadcastChannel === 'undefined') return () => {};
	const channel = new BroadcastChannel('marquassin');
	channel.onmessage = (e: MessageEvent<{ type: DocumentType; id: string }>) => f(e.data.type, e.data.id);
	return () => channel.close();
}
