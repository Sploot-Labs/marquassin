<script lang="ts">
	import { emblemes } from '#lib/emblemes.ts';
	import { siAbsente, visuelDe } from '#lib/visuels.ts';
	import Icone from './Icone.svelte';

	/** L'emblème dessiné pour le jeu, sinon le symbole de sa feuille. */
	let { jeu, symbole, taille = 2.25 }: { jeu: string; symbole: string; taille?: number } = $props();
	const dessin = $derived(Object.hasOwn(emblemes, jeu) ? emblemes[jeu] : undefined);
	const photo = $derived(visuelDe(jeu)?.vignette);
	let absente = $state(false);
</script>

{#if photo && !absente}
	<img src={photo} alt="" width="96" height="96" loading="lazy" decoding="async" {@attach siAbsente(() => (absente = true))} />
{:else if dessin}
	<svg viewBox="0 0 48 48" width="{taille}em" height="{taille}em" aria-hidden="true" focusable="false">
		<path class="plein" d={dessin[0]} /><path class="trait" d={dessin[1]} />
	</svg>
{:else}
	<Icone nom={symbole} taille={taille * 0.7} />
{/if}

<style>
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	svg {
		flex: none;
		display: block;
	}
	.plein {
		fill: var(--cadre);
	}
	.trait {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
