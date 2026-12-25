<script lang="ts">
	import type { Feuille } from '#lib/moteur/types.ts';
	import Embleme from './Embleme.svelte';

	/** Le haut de l'écran de lancement, dans l'univers du jeu. */
	let { feuille }: { feuille: Feuille | null } = $props();
</script>

<div class="ardoise enseigne">
	{#if feuille}<Embleme jeu={feuille.id} symbole={feuille.symbole} taille={5} />{/if}
	<h1>{feuille?.nom ?? 'Nouvelle partie'}</h1>
</div>

<style>
	.enseigne {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 1rem;
		align-items: center;
		min-height: 9.5rem;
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
		hyphens: manual;
	}
	@media (forced-colors: active), (prefers-contrast: more), print {
		.enseigne::after {
			display: none;
		}
	}
</style>
