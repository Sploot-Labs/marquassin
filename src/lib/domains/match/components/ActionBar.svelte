<script lang="ts">
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import type { Match, Position } from '../model/match.ts';
	import type { NextStep } from '../model/play.ts';
	import Icon from '#lib/shared/components/Icon.svelte';

	let {
		match,
		next,
		canDraw,
		onDraw,
		onUndo,
		onRedo,
		onView,
		onNext
	}: {
		match: Match;
		next: NextStep;
		/** While nothing is done, there is nothing to undo: the bar offers to draw the first player. */
		canDraw: boolean;
		onDraw: () => void;
		onUndo: () => void;
		onRedo: () => void;
		onView: (view: Position['vue']) => void;
		onNext: () => void;
	} = $props();

	const position = $derived(match.position);
	const neighbour = $derived('participant' in next ? match.participants.find((p) => p.id === next.participant) : null);
</script>

<div class="barre" role="group" aria-label="Actions de la partie">
	{#if canDraw}
		<button class="premier" type="button" onclick={onDraw}><Icon name="patte" />Qui commence ?</button>
	{:else}
		<button type="button" aria-disabled={!match.journal.length} onclick={onUndo}><Icon name="annuler" />Annuler</button>
		<button type="button" aria-disabled={!match.refaire.length} onclick={onRedo}><Icon name="retablir" />Rétablir</button>
	{/if}
	{#if position.vue === 'saisie'}
		<button class="vue" type="button" onclick={() => onView('tableau')}><Icon name="tableau" />Tableau</button>
	{:else}
		<button class="vue" type="button" onclick={() => onView('saisie')}><Icon name="crayon" />Saisie</button>
	{/if}
	<button class="suivant" type="button" onclick={onNext}>
		{#if next.type === 'terminer'}Voir le résultat
		{:else if next.type === 'nouvelle-manche'}{roundName(match.feuille, match.manches)}
		{:else if next.round !== position.manche}{roundName(match.feuille, next.round)}
		{:else}<span class="sr">Joueur suivant : </span><span class="qui">{neighbour?.nom}</span>{/if}
		<span class="fleche"><Icon name="retour" /></span>
	</button>
</div>

<style>
	.barre {
		position: fixed;
		inset: auto 0 0;
		z-index: 10;
		display: grid;
		grid-template-columns: repeat(3, minmax(3.5rem, auto)) minmax(0, 1fr);
		gap: 0.25rem;
		padding: 0.375rem 0.375rem calc(0.375rem + env(safe-area-inset-bottom));
		background: var(--papier);
		box-shadow: 0 -1px 0 var(--trait-doux);
	}
	.barre button {
		min-height: 3.5rem;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.1rem;
		padding: 0.25rem;
		border: 0;
		border-radius: var(--r2);
		background: none;
		font-size: 0.8125rem;
	}
	/* In place of « Annuler » and « Rétablir ». */
	.barre .premier {
		grid-column: span 2;
		font-weight: 700;
	}
	.barre button[aria-disabled='true'] {
		color: var(--encre-2);
		cursor: default;
	}
	.barre button:focus-visible {
		outline-offset: -3px;
	}
	.barre .suivant {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		min-width: 0;
		background: var(--bois);
		color: var(--sur-bois);
		font-size: 1.0625rem;
		font-weight: 750;
		line-height: 1.15;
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
	.fleche {
		rotate: 180deg;
	}
	@media (min-width: 64rem) {
		.barre .vue {
			display: none;
		}
		.barre {
			padding-inline: max(1.5rem, calc((100vw - 90rem) / 2 + 1.5rem));
			grid-template-columns: repeat(2, 5rem) minmax(0, 18rem);
		}
	}
	/* Low landscape, or very large text: nothing stays stuck. */
	@media (max-height: 26rem), (max-width: 18rem) {
		.barre {
			position: sticky;
			bottom: 0;
		}
	}
	@media (max-width: 18rem) {
		.barre {
			position: static;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.barre .suivant {
			grid-column: 1 / -1;
		}
	}
</style>
