<script lang="ts">
	import { videoOf } from '../model/video.ts';
	import { lookOf } from '../services/looks.svelte.ts';
	import Icon from '#lib/shared/components/Icon.svelte';

	/** A new tab: the setup or the match stays open. */
	let { game }: { game: { id: string; name: string } } = $props();
	const video = $derived(videoOf(game, lookOf(game.id).video));
</script>

{#if video}
	<div>
		<a class="btn" href={video.url} target="_blank" rel="noreferrer">
			<Icon name="video" />{video.selected ? 'Voir les règles en vidéo' : 'Chercher les règles en vidéo'}<span class="sr">, sur YouTube, nouvel onglet</span>
		</a>
	</div>
{/if}
