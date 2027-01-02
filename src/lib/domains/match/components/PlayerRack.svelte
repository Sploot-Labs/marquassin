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

	const players = $derived(results.participants.filter((x) => !x.participant.removed));
	const longest = $derived(Math.max(...players.map((x) => (x.total === null ? 0 : formatNumber(x.total).length))));
</script>

<ul class={['rack', { long: longest > 3 }]} aria-label="Choisir un joueur">
	{#each players as x (x.participant.id)}
		{const here = $derived(x.participant.id === activeId)}
		<li>
			<button type="button" data-color={x.participant.color} aria-current={here ? 'true' : undefined} onclick={() => onChoose(x.participant.id)}>
				<Token {...x.participant} />
				<span class="digits">{#if x.total === null}<span class="sr">vide</span>{:else}{formatNumber(x.total)}{/if}</span>
				<span class="small-name">{x.participant.name}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	.rack {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(4.75rem, 1fr));
		gap: 0.375rem;
	}
	.rack button {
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
		background: var(--paper);
		font-weight: 750;
		text-align: right;
	}
	.rack .digits {
		white-space: nowrap;
	}
	/* « −106 » or « 1 746 », at tarot: fewer plates on a row. */
	.long {
		grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
	}
	.rack :global(.token) {
		font-size: 0.8125rem;
	}
	.rack button[aria-current] {
		background: var(--player);
		color: #fff;
		--token-background: transparent;
	}
	.small-name {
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
		.rack button {
			min-height: 2.75rem;
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding-block: 0.1rem;
		}
		.small-name {
			grid-column: 2;
			grid-row: 1;
		}
		.rack .digits {
			grid-column: 3;
		}
	}
</style>
