<script lang="ts">
	import emblemes from '#lib/emblemes.svg?url';
	import { catalogue } from '#lib/jeux/catalogue.ts';
	import { siAbsente, visuelDe } from '#lib/visuels.ts';
	import Icone from './Icone.svelte';

	/** L'emblème dessiné pour le jeu, sinon le symbole de sa feuille. */
	let { jeu, symbole, taille = 2.25 }: { jeu: string; symbole: string; taille?: number } = $props();
	const dessin = $derived(catalogue.some((j) => j.id === jeu));
	const photo = $derived(visuelDe(jeu)?.vignette);
	let absente = $state(false);
</script>

{#if photo && !absente}
	<img src={photo} alt="" width="96" height="96" loading="lazy" decoding="async" {@attach siAbsente(() => (absente = true))} />
{:else if dessin}
	<svg viewBox="0 0 48 48" width="{taille}em" height="{taille}em" aria-hidden="true" focusable="false">
		<use href="{emblemes}#{jeu}" />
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
		fill: var(--cadre);
		flex: none;
		display: block;
	}
</style>
