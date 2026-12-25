<script lang="ts">
	import type { Partie } from '#lib/moteur/types.ts';
	import type { Resultats } from '#lib/moteur/calcul.ts';
	import { ecrireNombre, phraseResultat } from '#lib/moteur/textes.ts';
	import Jeton from '#lib/composants/Jeton.svelte';

	let { partie, resultats }: { partie: Partie; resultats: Resultats } = $props();
</script>

<div class="ardoise">
	<p class="phrase">{phraseResultat(partie, resultats)}</p>
	<ol>
		{#each resultats.classement as r (r.participant.id)}
			<li class={{ gagnant: r.gagnant }}>
				<span class="rang chiffres">{r.rang}<span class="sr">{r.rang === 1 ? 'er' : 'e'}{r.exAequo ? ' ex aequo' : ''}</span></span>
				<Jeton {...r.participant} />
				<span class="nom">{r.participant.nom}</span>
				<span class="total chiffres">{r.total === null ? 'vide' : ecrireNombre(r.total)}</span>
			</li>
		{/each}
	</ol>
	{#if resultats.casesVides}
		<p class="discret">
			{resultats.casesVides} case{resultats.casesVides > 1 ? 's' : ''} vide{resultats.casesVides > 1 ? 's' : ''}, sans effet sur les totaux.
		</p>
	{/if}
</div>

<style>
	.ardoise {
		background: var(--ardoise);
		color: var(--craie);
		border: 0.625rem solid var(--cadre);
		border-radius: 0.75rem;
		padding: 1rem;
		display: grid;
		gap: 0.75rem;
	}
	.phrase {
		font-family: var(--titre);
		font-size: 1.5rem;
		line-height: 1.2;
		text-wrap: balance;
	}
	li {
		display: grid;
		grid-template-columns: 1.5rem auto minmax(0, 1fr) auto;
		gap: 0.6rem;
		align-items: center;
		min-height: 3rem;
		border-top: 1px dashed var(--craie-2);
	}
	.nom {
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.total {
		font-size: 1.35rem;
		font-weight: 750;
	}
	.gagnant {
		font-weight: 750;
	}
	.gagnant .total {
		font-size: 1.9rem;
	}
	.discret {
		color: var(--craie-2);
	}
</style>
