interface Message {
	id: number;
	text: string;
	action?: { label: string; run: () => void };
}

class Messages {
	list = $state.raw<Message[]>([]);
	#n = 0;
	say(text: string, action?: Message['action']) {
		const id = ++this.#n;
		this.list = [...this.list.slice(-1), { id, text, action }];
		/* A message with an action stays until it is closed (WCAG 2.2.1). */
		if (!action) setTimeout(() => this.close(id), 6000);
	}
	close(id: number) {
		this.list = this.list.filter((m) => m.id !== id);
	}
}
export const messages = new Messages();
