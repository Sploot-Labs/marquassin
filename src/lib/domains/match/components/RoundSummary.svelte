<script lang="ts">
	import { isShown, roundName } from '#lib/domains/games/model/fields.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match, Participant } from '../model/match.ts';
	import type { CellResult } from '../model/scoring.ts';

	let { match, participant, result }: { match: Match; participant: Participant; result: CellResult | null | undefined } = $props();

	const round = $derived(match.position.manche);
	const computations = $derived(
		(match.feuille.calculs ?? []).filter(
			(c) => isShown(c) && (c.portee ?? 'manche') === (round === 'F' ? 'partie' : 'manche')
		)
	);
</script>

{#if computations.length || match.feuille.manches !== 1}
	<div class="recap paper">
		{#if computations.length}
			<dl>
				{#each computations as c (c.id)}
					{const v = $derived(result?.computations[c.id] ?? null)}
					<div>
						<dt>{c.libelle}</dt>
						<dd class="digits">{v === null ? 'à venir' : formatNumber(v)}</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if match.feuille.manches !== 1}
			<p class="points">
				<span>{participant.nom}, {roundName(match.feuille, round).toLowerCase()}</span>
				<strong class={['digits', { none: result?.score == null }]} data-round>{result?.score == null ? 'vide' : `${formatNumber(result.score)} ${Math.abs(result.score) > 1 ? 'points' : 'point'}`}</strong>
			</p>
		{/if}
	</div>
{/if}

<style>
	.recap {
		padding: 1rem;
		display: grid;
		gap: 0.75rem;
	}
	dl {
		margin: 0;
		display: grid;
		gap: 0.375rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.points {
		display: grid;
		gap: 0.25rem;
		max-width: none;
	}
	.points span {
		overflow-wrap: anywhere;
	}
	dl + .points {
		padding-top: 0.75rem;
		border-top: 1px solid var(--stroke-soft);
	}
	.points strong {
		font-family: var(--digits);
		font-synthesis: none;
		font-size: 2.25rem;
		font-weight: 800;
		line-height: 1.05;
		color: var(--wood);
	}
	.points .none {
		font-family: var(--text);
		font-size: 1.25rem;
		color: var(--ink-2);
	}
</style>
