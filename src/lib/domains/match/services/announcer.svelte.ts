/** What a screen reader hears. The page shows `text` in a live region. */
export class Announcer {
	text = $state('');
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** Replaces what was waiting. */
	now(text: string) {
		clearTimeout(this.#timer);
		this.text = text;
	}
	/** A single message after a burst of keys, built when it is said. */
	soon(build: () => string) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => (this.text = build()), 900);
	}
}
