<script lang="ts">
	import { videoDe } from '#lib/videos.ts';
	import Icone from './Icone.svelte';

	/** Un nouvel onglet : la préparation ou la partie reste ouverte. */
	let { jeu }: { jeu: { id: string; nom: string } } = $props();
	const video = $derived(videoDe(jeu));
</script>

{#if video}
	<div>
		<a class="btn" href={video.url} target="_blank" rel="noreferrer">
			<Icone nom="video" />{video.choisie ? 'Voir les règles en vidéo' : 'Chercher les règles en vidéo'}<span class="sr">, sur YouTube, nouvel onglet</span>
		</a>
	</div>
{/if}
