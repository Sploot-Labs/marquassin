<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Round } from '#lib/domains/games/model/sheet.ts';
	import { copyText } from '#lib/shared/device.ts';
	import type { Match } from '../model/match.ts';
	import type { Results } from '../model/scoring.ts';
	import { matchSummary } from '../model/text.ts';
	import { replay } from '../services/start.ts';
	import Result from './Result.svelte';
	import ScoreTable from './ScoreTable.svelte';

	let {
		match,
		results,
		onReopen,
		onCorrect
	}: {
		match: Match;
		results: Results;
		onReopen: () => void;
		onCorrect: (participant: string, round: Round) => void;
	} = $props();
</script>

<div class="fin pile ecran">
	<Result {match} {results} />
	<div class="rang actions">
		<button class="btn principal" type="button" onclick={() => replay(match)}>Rejouer avec les mêmes joueurs</button>
		<button class="btn" type="button" onclick={() => copyText(matchSummary(match))}>Copier le résumé</button>
		<a class="btn" href={resolve(`/imprimer?partie=${match.id}`)}>Imprimer</a>
		<button class="btn" type="button" onclick={onReopen}>Reprendre la partie</button>
	</div>
	<ScoreTable {match} {results} {onCorrect} />
	{#if match.note}<section class="papier"><h2>Note</h2><p class="note">{match.note}</p></section>{/if}
	<div><a class="btn nu" href={resolve('/')}>Changer de jeu</a></div>
</div>

<style>
	.fin {
		padding: 0 var(--gouttiere) 2rem;
		max-width: 64rem;
		margin-inline: auto;
	}
	.actions .principal {
		flex: 1 1 100%;
		min-height: 3.5rem;
	}
	.actions .btn {
		flex-grow: 1;
	}
	.note {
		white-space: pre-wrap;
	}
</style>
