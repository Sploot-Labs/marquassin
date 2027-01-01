<script lang="ts">
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { avatarOf, COLOR_SYMBOLS } from '../model/avatars.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import drawings from './avatars.svg?no-inline';
	/** `couleur` and `symbole` keep the names of the saved player, so that `{...player}` is enough. */
	let { couleur: color, symbole: symbol, large = false }: { couleur: string; symbole: string; large?: boolean } = $props();
</script>

<span class={['token', { large: large }]} data-color={color}>
	<svg viewBox="-6 -6 76 76" aria-hidden="true" focusable="false"><use href="{drawings}#{avatarOf(symbol)}" /></svg>
	{#if app.colorBlind}<span class="sign"><Icon name={COLOR_SYMBOLS[color] ?? 'rond'} size={0.7} /></span>{/if}
</span>

<style>
	.token {
		position: relative;
		display: inline-block;
		flex: none;
		width: 2.25em;
		height: 2.25em;
		border-radius: 50%;
		/* On its own colour, the token lets the background show. */
		background: var(--token-background, var(--player, #55626a));
		box-shadow: 0 0 0 2px var(--token-ring, transparent);
		print-color-adjust: exact;
		/* Touches go to the cell or button that holds it. */
		pointer-events: none;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	.large {
		font-size: 1.5rem;
	}
	.sign {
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
