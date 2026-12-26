<script lang="ts">
	import type { Partie } from '#lib/moteur/types.ts';
	import type { Resultats } from '#lib/moteur/calcul.ts';
	import { ecrireNombre, phraseResultat } from '#lib/moteur/textes.ts';
	import Jeton from '#lib/composants/Jeton.svelte';
	import Marcassin from '#lib/composants/Marcassin.svelte';

	let { partie, resultats }: { partie: Partie; resultats: Resultats } = $props();
</script>

<div class="ardoise">
	<div class="haut"><p class="phrase">{phraseResultat(partie, resultats)}</p>{#if resultats.classement.some((r) => r.gagnant)}<Marcassin pose="fete" ardoise />{/if}</div>
	<ol>
		{#each resultats.classement as r (r.participant.id)}
			<li class={{ gagnant: r.gagnant }} data-couleur={r.participant.couleur}>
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
		padding: 1.5rem 1rem;
		display: grid;
		gap: 1.25rem;
	}
	@media (max-width: 63.99rem) {
		.ardoise {
			margin-inline: calc(-1 * var(--gouttiere));
			padding: 0.75rem var(--gouttiere) 1.5rem;
			border-radius: 0 0 var(--r3) var(--r3);
		}
		.ardoise::before {
			mask: linear-gradient(transparent, #000 3rem);
		}
	}
	.haut {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.phrase {
		min-width: 0;
		font-family: var(--titre);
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
	.nom {
		overflow-wrap: anywhere;
		line-height: 1.2;
		font-size: 1.05rem;
	}
	.total {
		font-size: 1.35rem;
		font-weight: 750;
	}
	/* Qui gagne occupe sa ligne, dans sa couleur. */
	.gagnant {
		min-height: 4.25rem;
		margin-bottom: 0.25rem;
		background: var(--joueur, var(--ardoise-2));
		color: #fff;
		border-radius: var(--r2);
		font-weight: 750;
		--jeton-fond: #fff;
		--jeton-encre: var(--joueur);
	}
	.gagnant .nom {
		font-size: 1.25rem;
	}
	.gagnant .total {
		font-size: 2.2rem;
		letter-spacing: -0.02em;
	}
	.discret {
		color: var(--craie-2);
	}
	@media (forced-colors: active), print {
		.gagnant {
			border: 2px solid;
		}
	}
</style>
