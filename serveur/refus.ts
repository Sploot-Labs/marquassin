/** Refus prévu, montré tel quel à la personne. */
export class Refus extends Error {
	statut: number;
	constructor(statut: number, message: string) {
		super(message);
		this.statut = statut;
	}
}
