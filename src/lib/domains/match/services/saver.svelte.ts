import { app } from '#lib/shared/state/app.svelte.ts';
import { saveDraft } from '#lib/shared/storage/rescue.ts';
import type { Match } from '../model/match.ts';

const write = async (match: Match): Promise<unknown> => (await app.store()).save('partie', match);

/** Saves follow each other, in order, without blocking the screen. */
export class MatchSaver {
	/** The last save did not work: its draft stays. */
	failed = $state(false);
	#writes: Promise<unknown> = Promise.resolve();
	#write: (match: Match) => Promise<unknown>;

	constructor(to = write) {
		this.#write = to;
	}
	save(match: Match) {
		const dropDraft = saveDraft(match);
		this.#writes = this.#writes
			.then(async () => {
				await this.#write(match);
				dropDraft();
				this.failed = false;
			})
			.catch((e) => {
				console.error(e);
				this.failed = true;
			});
	}
	/** When everything requested so far is written. */
	async settled() {
		await this.#writes;
	}
}
