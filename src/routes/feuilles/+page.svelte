<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { CustomSheet } from '#lib/domains/games/model/sheet.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';

	let sheets = $state.raw<CustomSheet[] | null>(null);
	const load = async () => {
		sheets = await (await app.store()).list('sheet');
	};
	onMount(() => {
		load().catch(console.error);
		return onDocumentChange((t) => t === 'sheet' && void load());
	});
</script>

<svelte:head><title>Mes feuilles, Marquassin</title></svelte:head>
<div class="stack">
	<h1>Mes feuilles</h1>
	<p>Un jeu manque ? Décrivez son décompte en quelques réglages. La feuille s'ajoute à votre bibliothèque. Vous pouvez aussi <a href={resolve('/demander')}>nous le demander</a>.</p>
	<div><a class="btn primary" href={resolve('/feuilles/creer')}>Créer une feuille</a></div>
	{#if sheets?.length}
		<ul class="stack tight">
			{#each sheets as f (f.id)}
				<li class="paper">
					<h2>{f.sheet.name}</h2>
					<p class="quiet">{f.sheet.fields.length} catégorie{f.sheet.fields.length > 1 ? 's' : ''}{app.account ? `, ${shareName(f.share)}` : ''}</p>
					<div class="line">
						<a class="btn" aria-label="Jouer à {f.sheet.name}" href={resolve(`/nouvelle?jeu=${f.id}`)}>Jouer</a>
						<a class="btn" aria-label="Modifier {f.sheet.name}" href={resolve(`/feuilles/creer?id=${f.id}`)}>Modifier</a>
						<a class="btn" aria-label="Imprimer {f.sheet.name}" href={resolve(`/imprimer?jeu=${f.id}`)}>Imprimer</a>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	li {
		display: grid;
		gap: 0.5rem;
		max-width: 46rem;
	}
</style>
