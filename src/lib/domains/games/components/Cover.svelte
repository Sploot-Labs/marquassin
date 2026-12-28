<script lang="ts">
	import { artworkOf, freeSheetCover, onImageMissing } from '../services/artwork.ts';
	import Emblem from './Emblem.svelte';

	/** The box of the game: artwork and logo, otherwise its emblem on the slate. */
	let { game, symbol }: { game: string; symbol: string } = $props();
	const src = $derived(artworkOf(game)?.couverture ?? freeSheetCover(game));
	/** Offline, a cover never seen before is missing: the thumbnail is always there. */
	let missing = $state(false);
</script>

<span class={['couverture', { dessin: !src }]} data-couverture={game}>
	{#if src && !missing}
		<img {src} alt="" width="400" height="300" loading="lazy" decoding="async" {@attach onImageMissing(() => (missing = true))} />
	{:else}<Emblem {game} {symbol} size={4} />{/if}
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
	/* Without artwork: the emblem in large, in front of the landscape of the theme. */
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
