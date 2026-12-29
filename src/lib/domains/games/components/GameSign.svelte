<script lang="ts">
	import type { Sheet } from '../model/sheet.ts';
	import { artworkOf, onImageMissing } from '../services/artwork.ts';
	import Emblem from './Emblem.svelte';

	/** The top of the setup screen, in the world of the game. */
	let { sheet }: { sheet: Sheet | null } = $props();
	const artwork = $derived(sheet && artworkOf(sheet.id));
	/** Offline, a logo never seen before is missing: the name is written instead. */
	let missing = $state(false);
	const logo = $derived(missing ? null : artwork?.logo);
</script>

<div class={['slate signboard', { illustrated: artwork, pale: logo && !logo.clair, written: artwork && !logo }]}>
	{#if logo}
		<h1>
			<img
				src={logo.src}
				width={logo.largeur}
				height={logo.hauteur}
				style:--r={logo.largeur / logo.hauteur}
				alt={sheet?.nom}
				{@attach onImageMissing(() => (missing = true))}
			/>
		</h1>
	{:else}
		{#if sheet && !artwork}<Emblem game={sheet.id} symbol={sheet.symbole} size={5} />{/if}
		<h1>{sheet?.nom ?? 'Nouvelle partie'}</h1>
	{/if}
</div>

<style>
	/* Edge to edge, under the header: the artwork opens the screen. */
	.signboard {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 1rem;
		align-items: center;
		height: 11rem;
		margin: calc(-3.75rem - max(0.5rem, env(safe-area-inset-top))) calc(-1 * var(--gutter)) 0;
		padding: 4rem 1.25rem 1.25rem;
		overflow: hidden;
		border-radius: 0 0 var(--r3) var(--r3);
	}
	@media (min-width: 48rem) {
		.signboard {
			--logo-height: 9rem;
			height: 20rem;
			margin: 0;
			padding: 1.25rem;
			border-radius: var(--r3);
		}
	}
	/* The scene, at the foot of the sign. */
	.signboard::after {
		content: '';
		position: absolute;
		inset: auto 0 0;
		z-index: -1;
		height: 5rem;
		background: var(--frame);
		opacity: 0.22;
		mask: var(--scene) 0 100% / auto 100% repeat-x;
		pointer-events: none;
	}
	h1 {
		font-family: var(--letters);
		font-synthesis: none;
		font-size: clamp(1.5rem, 1rem + 3vw, 2.5rem);
		overflow-wrap: anywhere;
	}
	/* The artwork of the box, darkened in the centre under the logo. */
	.illustrated {
		grid-template-columns: minmax(0, 1fr);
	}
	.illustrated::before {
		background: var(--image, var(--slate)) 50% 35% / cover;
		mask: none;
	}
	.illustrated::after {
		inset: 0;
		height: auto;
		background: linear-gradient(var(--slate) 2.25rem, transparent 6.5rem), radial-gradient(60% 60% at 50% 58%, var(--slate) 35%, transparent);
		opacity: 0.8;
		mask: none;
	}
	.illustrated h1 {
		display: grid;
		place-items: center;
		text-align: center;
	}
	/* Same area for a wide logo or a square one. */
	img {
		width: min(100%, 26rem, var(--logo-height, 5.75rem) * var(--r));
		height: auto;
		filter: drop-shadow(0 2px 6px rgb(0 0 0 / 0.6));
	}
	/* A dark logo sits on a light halo. */
	.pale::after {
		background: linear-gradient(var(--slate) 2.25rem, transparent 6.5rem), radial-gradient(60% 60% at 50% 58%, #fff 35%, transparent);
		opacity: 0.85;
	}
	/* A written name needs an even background along its whole length. */
	.written::after {
		background: var(--slate);
		opacity: 0.84;
	}
	.pale img {
		filter: none;
	}
	@media (forced-colors: active), (prefers-contrast: more), print {
		.signboard::before,
		.signboard::after {
			display: none;
		}
	}
</style>
