import type { Documents, DocumentType } from '../documents/types.ts';

/**
 * The only door to the data. The rest of the site does not know it is IndexedDB, and
 * synchronisation goes through the same methods.
 */
export interface Store {
	/** Documents that are not deleted, most recent first. */
	list<T extends DocumentType>(type: T): Promise<Documents[T][]>;
	get<T extends DocumentType>(type: T, id: string): Promise<Documents[T] | null>;
	/** Merges with the saved copy and returns the result. */
	save<T extends DocumentType>(type: T, doc: Documents[T]): Promise<Documents[T]>;
	/** Permanent deletion: only a trace is left for synchronisation. */
	delete(type: DocumentType, id: string): Promise<void>;
	/** Stores a document from the server, without putting it back in the queue. */
	receive<T extends DocumentType>(type: T, doc: Documents[T], replace?: boolean): Promise<void>;
	/** Erases from the device without telling the server. */
	forget(type: DocumentType, id: string): Promise<void>;
	queue(): Promise<Outgoing[]>;
	/** Content to send, deletion trace included. */
	toSend(outgoing: Outgoing): Promise<Documents[DocumentType] | null>;
	/** Removes from the queue, unless the document changed since. */
	markSent(outgoing: Outgoing[]): Promise<void>;
	getSetting<T>(key: string): Promise<T | undefined>;
	setSetting(key: string, value: unknown): Promise<void>;
	/** Unreadable documents, put aside rather than lost. */
	unreadable(): Promise<unknown[]>;
}

export interface Outgoing {
	key: string;
	type: DocumentType;
	id: string;
	updatedAt: number;
}
