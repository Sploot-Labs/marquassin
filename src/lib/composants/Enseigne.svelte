<script lang="ts">
	import type { Feuille } from '#lib/moteur/types.ts';
	import { siAbsente, visuelDe } from '#lib/visuels.ts';
	import Embleme from './Embleme.svelte';

	/** Le haut de l'écran de lancement, dans l'univers du jeu. */
	let { feuille }: { feuille: Feuille | null } = $props();
	const visuel = $derived(feuille && visuelDe(feuille.id));
	/** Hors ligne, un logo jamais vu manque : le nom s'écrit. */
	let absent = $state(false);
	const logo = $derived(absent ? null : visuel?.logo);
</script>

<div class={['ardoise enseigne', { illustree: visuel, pale: logo && !logo.clair, ecrite: visuel && !logo }]}>
	{#if logo}
		<h1>
			<img
				src={logo.src}
				width={logo.largeur}
				height={logo.hauteur}
				style:--r={logo.largeur / logo.hauteur}
				alt={feuille?.nom}
				{@attach siAbsente(() => (absent = true))}
			/>
		</h1>
	{:else}
		{#if feuille && !visuel}<Embleme jeu={feuille.id} symbole={feuille.symbole} taille={5} />{/if}
		<h1>{feuille?.nom ?? 'Nouvelle partie'}</h1>
	{/if}
</div>

<style>
	.enseigne {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 1rem;
		align-items: center;
		height: 12rem;
		padding: 1rem 1rem 1.75rem;
		overflow: hidden;
	}
	/* La scène, au pied de l'enseigne. */
	.enseigne::after {
		content: '';
		position: absolute;
		inset: auto 0 0;
		z-index: -1;
		height: 5rem;
		background: var(--cadre);
		opacity: 0.22;
		mask: var(--scene) 0 100% / auto 100% repeat-x;
		pointer-events: none;
	}
	h1 {
		font-family: var(--lettres);
		font-synthesis: none;
		font-size: clamp(1.5rem, 1rem + 3vw, 2.5rem);
		overflow-wrap: anywhere;
	}
	/* L'illustration de la boîte, assombrie au centre sous le logo. */
	.illustree {
		grid-template-columns: minmax(0, 1fr);
		padding: 1rem;
	}
	.illustree::before {
		background: var(--image, var(--ardoise)) 50% 35% / cover;
		mask: none;
	}
	.illustree::after {
		inset: 0;
		height: auto;
		background: radial-gradient(closest-side, var(--ardoise), transparent);
		opacity: 0.75;
		mask: none;
	}
	.illustree h1 {
		display: grid;
		place-items: center;
		text-align: center;
	}
	/* Même surface pour un logo large ou carré. */
	img {
		width: min(100%, 26rem, 9rem * var(--r));
		height: auto;
		filter: drop-shadow(0 2px 6px rgb(0 0 0 / 0.6));
	}
	/* Un logo foncé se pose sur un halo clair. */
	.pale::after {
		background: radial-gradient(closest-side, #fff 45%, transparent);
		opacity: 0.85;
	}
	/* Un nom écrit demande un fond uni sous toute sa longueur. */
	.ecrite::after {
		background: var(--ardoise);
		opacity: 0.84;
	}
	.pale img {
		filter: none;
	}
	@media (forced-colors: active), (prefers-contrast: more), print {
		.enseigne::before,
		.enseigne::after {
			display: none;
		}
	}
</style>
