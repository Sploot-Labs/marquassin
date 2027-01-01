/** An expected refusal. Its message is shown to the person as is. */
export class Refusal extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}
