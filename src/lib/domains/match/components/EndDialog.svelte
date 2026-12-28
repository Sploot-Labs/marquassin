<script lang="ts">
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import type { Match } from '../model/match.ts';
	import { nothingEntered, type Omission } from '../model/scoring.ts';
	import { isReceived } from '../services/list.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import Dialog from '#lib/shared/components/Dialog.svelte';

	let {
		match,
		omissions,
		open = $bindable(false),
		onFinish,
		onDiscard,
		onComplete
	}: {
		match: Match;
		omissions: Omission[];
		open?: boolean;
		onFinish: () => void;
		onDiscard: () => void;
		onComplete: (omission: Omission) => void;
	} = $props();

	const empty = $derived(nothingEntered(match));
	/** A friend's match: only they can give it up. */
	const received = $derived(isReceived(match));
</script>

<Dialog title={empty ? 'Aucun point saisi' : 'Il manque des points'} bind:open>
	{#if empty}
		<p>Cette partie n'a pas de score. Continuez-la, {received ? 'ou revenez-y plus tard.' : 'ou abandonnez-la : elle ne sera pas gardée.'}</p>
		<button class="btn principal" type="button" onclick={() => (open = false)}>Continuer la partie</button>
		{#if !received}<button class="btn danger" type="button" onclick={onDiscard}>Abandonner la partie</button>{/if}
	{:else}
		<p>Une manche vide n'ajoute rien au total, ce qui peut changer le gagnant. Touchez-la pour la compléter.</p>
		<ul class="pile serre">
			{#each omissions as o (`${o.participant.id}|${o.round}`)}
				<li><button class="btn manque" type="button" onclick={() => { open = false; onComplete(o); }}><Token {...o.participant} />{o.participant.nom}, {roundName(match.feuille, o.round).toLowerCase()}</button></li>
			{/each}
		</ul>
		<button class="btn principal" type="button" onclick={onFinish}>Voir le résultat quand même</button>
	{/if}
</Dialog>

<style>
	.manque {
		width: 100%;
		justify-content: flex-start;
		text-align: left;
	}
</style>
