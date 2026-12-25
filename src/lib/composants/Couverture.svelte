<script lang="ts">
	import { siAbsente, visuelDe } from '#lib/visuels.ts';
	import Embleme from './Embleme.svelte';

	/** La boîte du jeu : illustration et logo, sinon son emblème sur l'ardoise. */
	let { jeu, symbole }: { jeu: string; symbole: string } = $props();
	const src = $derived(visuelDe(jeu)?.couverture);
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
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
</style>
