<script lang="ts">
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { lookOf } from '#lib/domains/games/model/look.ts';
	import type { Round } from '#lib/domains/games/model/sheet.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match, Participant } from '../model/match.ts';
	import { allRounds, canAddRound } from '../model/play.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';

	let {
		match,
		participant,
		total,
		onRound,
		onNewRound
	}: {
		match: Match;
		participant: Participant;
		total: number | null;
		onRound: (round: Round) => void;
		onNewRound: () => void;
	} = $props();

	const look = $derived(lookOf(match.feuille.id));
	/** Keeps the tab of the current round visible, without moving the page. */
	const center = (here: boolean) => (b: HTMLElement) => {
		const l = b.parentElement;
		if (here && l) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
	};
</script>

<div class="ardoise">
	<h2 id="joueur-actif" tabindex="-1"><Token {...participant} large /><span class="qui">{participant.nom}</span></h2>
	<p class="total">
		<span>Total</span>
		<strong class={['chiffres', { rien: total === null }]} data-total>{total === null ? 'vide' : formatNumber(total)}</strong>
	</p>
	{#if match.feuille.manches !== 1}
		{const list = $derived(allRounds(match))}
		<div class="manches" role="group" aria-label="Manche">
			{#each list as m (m)}
				{const here = $derived(m === match.position.manche)}
				{const name = $derived(roundName(match.feuille, m))}
				{const rule = $derived(m === 'F' ? undefined : look.regles?.[m])}
				<button type="button" aria-current={here ? 'true' : undefined} onclick={() => onRound(m)} {@attach center(here)}>
					{#if list.length <= 4 || here || m === 'F'}<span>{name}</span>{:else}<span class="sr">{name}</span><span aria-hidden="true">{m + 1}</span>{/if}
					{#if rule && (list.length <= 4 || here)}<small>{rule}</small>{/if}
				</button>
			{/each}
			{#if match.feuille.manches === null && canAddRound(match)}
				<button type="button" aria-label="Ajouter : {roundName(match.feuille, match.manches).toLowerCase()}" onclick={onNewRound}><Icon name="plus" /></button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.ardoise {
		position: sticky;
		top: 0;
		z-index: 5;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem 0.75rem;
		align-items: center;
		padding: 0.5rem 1rem 1rem;
	}
	.ardoise h2 {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		font-size: 1.45rem;
	}
	.qui {
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.total {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		color: var(--craie-2);
	}
	.total strong {
		font-size: 3rem;
		letter-spacing: -0.03em;
		line-height: 1;
		font-weight: 800;
		color: var(--craie);
	}
	.total .rien {
		font-size: 1.35rem;
		letter-spacing: 0;
		line-height: 3rem;
		font-weight: 500;
	}
	/* The rounds as tabs, with what they change. */
	.manches {
		grid-column: 1 / -1;
		position: relative;
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		scrollbar-width: none;
		margin: -4px;
		padding: 4px;
	}
	.manches button {
		flex: 1 0 auto;
		min-width: 3rem;
		min-height: 2.75rem;
		display: grid;
		place-content: center;
		justify-items: center;
		padding: 0.25rem 0.75rem;
		border: 1.5px solid color-mix(in srgb, var(--craie) 45%, transparent);
		border-radius: var(--r1);
		background: var(--ardoise);
		color: var(--craie);
		font-weight: 700;
		line-height: 1.15;
	}
	.manches small {
		font-size: 0.8125rem;
		font-weight: 450;
	}
	.manches [aria-current] {
		border-color: var(--vif);
		background: var(--vif);
		color: var(--ardoise);
	}
	/* On a phone, the header of the page and the slate are one, edge to edge. */
	@media (max-width: 63.99rem) {
		.ardoise {
			margin-inline: calc(-1 * var(--gouttiere));
			padding-inline: var(--gouttiere);
			border-radius: 0 0 var(--r3) var(--r3);
		}
		.ardoise::before {
			mask: linear-gradient(transparent, #000 3rem);
		}
	}
	/* Low landscape, or very large text: nothing stays stuck. */
	@media (max-height: 26rem), (max-width: 18rem) {
		.ardoise {
			position: static;
		}
	}
	@media (max-height: 26rem) and (min-width: 30rem) {
		.ardoise {
			position: sticky;
			padding-block: 0.1rem;
			grid-template-columns: minmax(0, 1fr) auto auto;
		}
		.manches {
			grid-column: auto;
			max-width: 45vw;
		}
		.total strong {
			font-size: 1.6rem;
		}
	}
</style>
