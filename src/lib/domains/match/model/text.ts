import { fieldsOf, formatValue, hasFinalRound, roundName } from '#lib/domains/games/model/fields.ts';
import type { Round } from '#lib/domains/games/model/sheet.ts';
import { formatNumber, joinNames } from '#lib/shared/model/text.ts';
import type { Match } from './match.ts';
import { readEntry } from './play.ts';
import { computeScores, type Results } from './scoring.ts';

export function fileName(match: Match): string {
	const name = match.feuille.nom
		.normalize('NFD')
		.replace(/[^a-z0-9]+/gi, '-')
		.toLowerCase();
	return `${name}-${new Date(match.creeLe).toISOString().slice(0, 10)}.csv`;
}

/** Sentence of the result, shared by the screen, the summary and the printout. */
export function resultSentence(match: Match, r: Results = computeScores(match)): string {
	const winners = r.ranking.filter((x) => x.winner);
	const victory = winners[0]?.victory;
	if (victory && winners.length === 1)
		return `Victoire de ${winners[0]!.participant.nom} : ${victory.toLowerCase()}.`;
	const total = winners[0]?.total;
	if (winners.length === 0 || total === null || total === undefined)
		return 'Aucun score saisi.';
	const points = `${formatNumber(total)} ${Math.abs(total) > 1 ? 'points' : 'point'}`;
	if (match.feuille.mode === 'cooperatif') return `Score du groupe : ${points}.`;
	if (r.ranking.length < 2) return `${winners[0]!.participant.nom} : ${points}.`;
	if (winners.length === 1) {
		const end = r.tieBreak ? `, départage : ${r.tieBreak.toLowerCase()}` : '';
		return `Victoire de ${winners[0]!.participant.nom} avec ${points}${end}.`;
	}
	return `Victoire partagée entre ${joinNames(winners.map((g) => g.participant.nom))} avec ${points}.`;
}

export function matchSummary(match: Match): string {
	const r = computeScores(match);
	const day = new Date(match.termineeLe ?? match.creeLe).toLocaleDateString('fr-FR', {
		dateStyle: 'long'
	});
	const lines = r.ranking.map(
		(x) =>
			`${x.rank}. ${x.participant.nom} : ${x.total === null ? 'aucun score' : formatNumber(x.total)}`
	);
	const headline =
		match.statut === 'terminee' ? resultSentence(match, r) : 'Partie en cours.';
	return [`${match.feuille.nom}, ${day}`, headline, ...lines, match.note && `Note : ${match.note}`]
		.filter(Boolean)
		.join('\n');
}

/* A spreadsheet runs a text cell that starts like this. */
function csvCell(x: string | number | null): string {
	if (x === null) return '';
	if (typeof x === 'number') return String(x).replace('.', ',');
	const safe = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
	return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** CSV readable by a French spreadsheet: semicolon and byte order mark. */
export function matchCsv(match: Match): string {
	const r = computeScores(match);
	const { feuille: sheet, participants } = match;
	const lines: (string | number | null)[][] = [
		['Manche', 'Catégorie', ...participants.map((p) => p.nom)]
	];
	const steps: Round[] = Array.from({ length: match.manches }, (_, i) => i);
	if (hasFinalRound(sheet)) steps.push('F');
	for (const m of steps) {
		for (const c of fieldsOf(sheet, m))
			lines.push([
				roundName(sheet, m),
				c.libelle,
				...participants.map((p) => {
					const v = readEntry(match, m, p.id, c.id);
					return typeof v === 'number' ? v : formatValue(c, v);
				})
			]);
		lines.push([
			roundName(sheet, m),
			'Score',
			...r.participants.map((x) => (m === 'F' ? (x.final?.score ?? null) : x.rounds[m]!.score))
		]);
	}
	lines.push(['Total', '', ...r.participants.map((x) => x.total)]);
	lines.push(['Rang', '', ...r.participants.map((x) => (x.participant.retire ? null : x.rank))]);
	return '\ufeff' + lines.map((l) => l.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
