<script lang="ts">
	import emblems from '#lib/generated/emblems.svg?url';
	import { catalogue } from '#lib/generated/catalogue.ts';
	import { artworkOf, onImageMissing } from '../services/artwork.ts';
	import Icon from '#lib/shared/components/Icon.svelte';

	/** The emblem drawn for the game, otherwise the symbol of its sheet. */
	let { game, symbol, size = 2.25 }: { game: string; symbol: string; size?: number } = $props();
	const drawn = $derived(catalogue.some((j) => j.id === game));
	const thumbnail = $derived(artworkOf(game)?.thumbnail);
	let missing = $state(false);
</script>

{#if thumbnail && !missing}
	<img src={thumbnail} alt="" width="96" height="96" loading="lazy" decoding="async" {@attach onImageMissing(() => (missing = true))} />
{:else if drawn}
	<svg viewBox="0 0 48 48" width="{size}em" height="{size}em" aria-hidden="true" focusable="false">
		<use href="{emblems}#{game}" />
	</svg>
{:else}
	<Icon name={symbol} size={size * 0.7} />
{/if}

<style>
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	svg {
		fill: var(--frame);
		flex: none;
		display: block;
	}
</style>
