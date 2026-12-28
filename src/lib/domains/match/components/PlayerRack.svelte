<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Results } from '../model/scoring.ts';
	import Token from '#lib/domains/players/components/Token.svelte';

	let {
		results,
		activeId,
		onChoose
	}: {
		results: Results;
		activeId: string;
		onChoose: (participant: string) => void;
	} = $props();

	const players = $derived(results.participants.filter((x) => !x.participant.retire));
</script>

<ul class="ratelier" aria-label="Choisir un joueur">
	{#each players as x (x.participant.id)}
		{const here = $derived(x.participant.id === activeId)}
		<li>
			<button type="button" data-couleur={x.participant.couleur} aria-current={here ? 'true' : undefined} onclick={() => onChoose(x.participant.id)}>
				<Token {...x.participant} />
				<span class="chiffres">{#if x.total === null}<span class="sr">vide</span>{:else}{formatNumber(x.total)}{/if}</span>
				<span class="petit-nom">{x.participant.nom}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	.ratelier {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(4.75rem, 1fr));
		gap: 0.375rem;
	}
	.ratelier button {
		width: 100%;
		height: 100%;
		min-height: 3.25rem;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0 0.3rem;
		padding: 0.4rem 0.5rem;
		border: 1px solid transparent;
		border-radius: var(--r1);
		background: var(--papier);
		font-weight: 750;
		text-align: right;
	}
	/* « −102 » fits on one line, with four players on a small phone. */
	.ratelier .chiffres {
		white-space: nowrap;
	}
	.ratelier :global(.jeton) {
		font-size: 0.8125rem;
	}
	.ratelier button[aria-current] {
		background: var(--joueur);
		color: #fff;
		--jeton-fond: transparent;
	}
	.petit-nom {
		grid-column: 1 / -1;
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
	}
	/* A row of low plates: the keypad moves back above the bar. */
	@media (max-height: 26rem) and (min-width: 30rem) {
		.ratelier button {
			min-height: 2.75rem;
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding-block: 0.1rem;
		}
		.petit-nom {
			grid-column: 2;
			grid-row: 1;
		}
		.ratelier .chiffres {
			grid-column: 3;
		}
	}
</style>
