<script lang="ts">
	import { app } from '#lib/etat/app.svelte.ts';
	import { avatarDe, SYMBOLE_DE } from '#lib/etat/avatars.ts';
	import Icone from './Icone.svelte';
	import planche from './avatars.svg?no-inline';
	let { couleur, symbole, grand = false }: { couleur: string; symbole: string; grand?: boolean } =
		$props();
</script>

<span class={['jeton', { grand }]} data-couleur={couleur}>
	<svg viewBox="-6 -6 76 76" aria-hidden="true" focusable="false"><use href="{planche}#{avatarDe(symbole)}" /></svg>
	{#if app.daltonien}<span class="signe"><Icone nom={SYMBOLE_DE[couleur] ?? 'rond'} taille={0.7} /></span>{/if}
</span>

<style>
	.jeton {
		position: relative;
		display: inline-block;
		flex: none;
		width: 2.25em;
		height: 2.25em;
		border-radius: 50%;
		/* Sur sa propre couleur, le jeton laisse voir le fond. */
		background: var(--jeton-fond, var(--joueur, #55626a));
		box-shadow: 0 0 0 2px var(--jeton-cercle, transparent);
		print-color-adjust: exact;
		/* Le toucher va à la case ou au bouton qui le porte. */
		pointer-events: none;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	.grand {
		font-size: 1.5rem;
	}
	.signe {
		position: absolute;
		right: -0.25em;
		bottom: -0.2em;
		display: grid;
		place-items: center;
		width: 1.05em;
		height: 1.05em;
		border-radius: 50%;
		background: #fff;
		color: #2b1a12;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35);
	}
</style>
