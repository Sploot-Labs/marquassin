<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { app, ecouterDocuments } from '#lib/etat/app.svelte.ts';
	import { listerParties } from '#lib/etat/liens.ts';
	import { ecrireDate, nomPartage } from '#lib/etat/outils.ts';
	import { enumerer, phraseResultat } from '#lib/moteur/textes.ts';
	import type { Partie } from '#lib/moteur/types.ts';

	let parties = $state.raw<Partie[] | null>(null);
	let jeu = $state('');
	let joueur = $state('');
	let limite = $state(30);

	const charger = async () => {
		parties = (await listerParties()).sort((a, b) => b.creeLe - a.creeLe);
	};
	onMount(() => {
		charger().catch(console.error);
		return ecouterDocuments((t) => t === 'partie' && void charger());
	});
	const jeux = $derived([...new Map((parties ?? []).map((p) => [p.feuille.id, p.feuille.nom]))]);
	const joueurs = $derived([
		...new Map((parties ?? []).flatMap((p) => p.participants.flatMap((x) => x.joueurs.map((j) => [j.id, j.nom] as const))))
	]);
	const visibles = $derived(
		(parties ?? []).filter(
			(p) =>
				(!jeu || p.feuille.id === jeu) &&
				(!joueur || p.participants.some((x) => x.joueurs.some((j) => j.id === joueur)))
		)
	);
	import { ambianceDe } from '#lib/jeux/index.ts';
	import Embleme from '#lib/composants/Embleme.svelte';
	import Icone from '#lib/composants/Icone.svelte';
</script>

<svelte:head><title>Historique, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Historique</h1>
	{#if parties?.length}
		<div class="rang filtres">
			<div class="champ dedans">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={jeu}>
					<option value="">Tous</option>
					{#each jeux as [id, nom] (id)}<option value={id}>{nom}</option>{/each}
				</select>
			</div>
			<div class="champ dedans">
				<label for="joueur">Joueur</label>
				<select id="joueur" bind:value={joueur}>
					<option value="">Tous</option>
					{#each joueurs as [id, nom] (id)}<option value={id}>{nom}</option>{/each}
				</select>
			</div>
		</div>
		<p role="status">{visibles.length} partie{visibles.length > 1 ? 's' : ''}</p>
		<ul class="liste">
			{#each visibles.slice(0, limite) as p (p.id)}
				<li>
					<a class="papier" href={resolve(`/partie?id=${p.id}`)}>
						<span class="vignette" data-ambiance={ambianceDe(p.feuille)} data-jeu={p.feuille.id}><Embleme jeu={p.feuille.id} symbole={p.feuille.symbole} /></span>
						<strong>{p.feuille.nom}</strong>
						<span>{p.statut === 'terminee' ? phraseResultat(p) : 'En cours, à reprendre.'}</span>
						<span class="discret">
							{ecrireDate(p.creeLe)}, {enumerer(p.participants.map((x) => x.nom))}{#if app.compte}. {nomPartage(p.partage)}{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if visibles.length > limite}
			<div><button class="btn" type="button" onclick={() => (limite += 30)}>Afficher 30 parties de plus</button></div>
		{/if}
	{:else if parties}
		<p>Aucune partie pour l'instant. Vos scores apparaîtront ici dès la première case remplie.</p>
		<div><a class="btn principal" href={resolve('/')}>Choisir un jeu</a></div>
	{:else}
		<p>Lecture des parties…</p>
	{/if}
</div>

<style>
	.filtres .champ {
		flex: 1 1 9rem;
		max-width: 18rem;
	}
	.liste {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(24rem, 100%), 1fr));
	}
	a.papier {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 1rem;
		height: 100%;
		padding: 0.75rem;
		align-content: center;
		line-height: 1.35;
		text-decoration: none;
	}
	.vignette {
		grid-row: 1 / span 3;
		width: 5rem;
		height: 5rem;
	}
	a.papier > :not(.vignette) {
		grid-column: 2;
	}
	a.papier strong {
		font-size: 1.1rem;
	}
	a.papier .discret {
		font-size: 0.9rem;
	}
	a:hover strong {
		text-decoration: underline;
	}
</style>
