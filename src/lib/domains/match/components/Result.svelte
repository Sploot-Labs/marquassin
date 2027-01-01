<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match } from '../model/match.ts';
	import type { Results } from '../model/scoring.ts';
	import { resultSentence } from '../model/text.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import Boar from '#lib/shared/components/Boar.svelte';

	let { match, results }: { match: Match; results: Results } = $props();
</script>

<div class="slate">
	<div class="top"><p class="sentence">{resultSentence(match, results)}</p>{#if results.ranking.some((r) => r.winner)}<Boar pose="celebrating" onDark />{/if}</div>
	<ol>
		{#each results.ranking as r (r.participant.id)}
			<li class={{ winner: r.winner }} data-color={r.participant.color}>
				<span class="line digits">{r.rank}<span class="sr">{r.rank === 1 ? 'er' : 'e'}{r.tied ? ' ex aequo' : ''}</span></span>
				<Token {...r.participant} />
				<span class="name">{r.participant.name}</span>
				<span class="total digits">{r.total === null ? 'vide' : formatNumber(r.total)}</span>
			</li>
		{/each}
	</ol>
	{#if results.emptyCells}
		<p class="quiet">
			{results.emptyCells} case{results.emptyCells > 1 ? 's' : ''} vide{results.emptyCells > 1 ? 's' : ''}, sans effet sur les totaux.
		</p>
	{/if}
</div>

<style>
	.slate {
		padding: 1.5rem 1rem;
		display: grid;
		gap: 1.25rem;
	}
	@media (max-width: 63.99rem) {
		.slate {
			margin-inline: calc(-1 * var(--gutter));
			padding: 0.75rem var(--gutter) 1.5rem;
			border-radius: 0 0 var(--r3) var(--r3);
		}
		.slate::before {
			mask: linear-gradient(transparent, #000 3rem);
		}
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.sentence {
		min-width: 0;
		font-family: var(--title);
		font-size: clamp(1.8rem, 1.4rem + 2vw, 2.6rem);
		line-height: 1.1;
		text-wrap: balance;
	}
	li {
		display: grid;
		grid-template-columns: 1.25rem auto minmax(0, 1fr) auto;
		gap: 0.7rem;
		align-items: center;
		min-height: 3.25rem;
		padding-inline: 0.75rem;
	}
	.name {
		overflow-wrap: anywhere;
		line-height: 1.2;
		font-size: 1.05rem;
	}
	.total {
		font-size: 1.35rem;
		font-weight: 750;
	}
	/* Whoever wins takes the whole line, in their colour. */
	.winner {
		min-height: 4.25rem;
		margin-bottom: 0.25rem;
		background: var(--player, var(--slate-2));
		color: #fff;
		border-radius: var(--r2);
		font-weight: 750;
		--token-background: transparent;
	}
	.winner .name {
		font-size: 1.25rem;
	}
	.winner .total {
		font-size: 2.2rem;
		letter-spacing: -0.02em;
	}
	.quiet {
		color: var(--chalk-2);
	}
	@media (forced-colors: active), print {
		.winner {
			border: 2px solid;
		}
	}
</style>
