<script lang="ts">
	import { couvertureLibre, siAbsente, visuelDe } from '#lib/visuels.ts';
	import Embleme from './Embleme.svelte';

	/** La boîte du jeu : illustration et logo, sinon son emblème sur l'ardoise. */
	let { jeu, symbole }: { jeu: string; symbole: string } = $props();
	const src = $derived(visuelDe(jeu)?.couverture ?? couvertureLibre(jeu));
	/** Hors ligne, une couverture jamais vue manque : la vignette, elle, est toujours là. */
	let absente = $state(false);
</script>

<span class={['couverture', { dessin: !src }]} data-couverture={jeu}>
	{#if src && !absente}
		<img {src} alt="" width="400" height="300" loading="lazy" decoding="async" {@attach siAbsente(() => (absente = true))} />
	{:else}<Embleme {jeu} {symbole} taille={4} />{/if}
</span>

<style>
	.couverture {
		display: grid;
		place-items: center;
		overflow: hidden;
		aspect-ratio: 4 / 3;
		background: var(--ardoise);
		color: var(--craie);
		border-radius: var(--r2);
	}
	/* Sans illustration : l'emblème en grand, devant le paysage de l'ambiance. */
	.dessin {
		position: relative;
		isolation: isolate;
		background: linear-gradient(var(--ardoise-2), var(--ardoise));
	}
	.dessin::before {
		content: '';
		position: absolute;
		inset: auto 0 0;
		z-index: -1;
		height: 45%;
		background: var(--cadre);
		opacity: 0.35;
		mask: var(--scene) 50% 100% / auto 100% repeat-x;
	}
	.dessin :global(svg) {
		width: auto;
		height: 62%;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
</style>
