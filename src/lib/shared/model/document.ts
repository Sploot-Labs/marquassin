export type Share =
	| { type: 'device' }
	| { type: 'account'; id: string }
	| { type: 'group'; id: string };

export interface BaseDocument {
	id: string;
	share: Share;
	createdAt: number;
	updatedAt: number;
	deletedAt?: number;
}
