<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { themeOf } from '#lib/domains/games/services/catalog.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { resultSentence } from '#lib/domains/match/model/text.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { formatDate, joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';

	let matches = $state.raw<Match[] | null>(null);
	let game = $state('');
	let player = $state('');
	let limit = $state(30);

	const load = async () => {
		matches = (await listMatches()).sort((a, b) => b.creeLe - a.creeLe);
	};
	onMount(() => {
		load().catch(console.error);
		return onDocumentChange((t) => t === 'partie' && void load());
	});
	const games = $derived([...new Map((matches ?? []).map((p) => [p.feuille.id, p.feuille.nom]))]);
	const players = $derived([
		...new Map((matches ?? []).flatMap((p) => p.participants.flatMap((x) => x.joueurs.map((j) => [j.id, j.nom] as const))))
	]);
	const visible = $derived(
		(matches ?? []).filter(
			(p) =>
				(!game || p.feuille.id === game) &&
				(!player || p.participants.some((x) => x.joueurs.some((j) => j.id === player)))
		)
	);
	import Emblem from '#lib/domains/games/components/Emblem.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
</script>

<svelte:head><title>Historique, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Historique</h1>
	{#if matches?.length}
		<div class="rang filtres">
			<div class="champ dedans">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={game}>
					<option value="">Tous</option>
					{#each games as [id, name] (id)}<option value={id}>{name}</option>{/each}
				</select>
			</div>
			<div class="champ dedans">
				<label for="joueur">Joueur</label>
				<select id="joueur" bind:value={player}>
					<option value="">Tous</option>
					{#each players as [id, name] (id)}<option value={id}>{name}</option>{/each}
				</select>
			</div>
		</div>
		<p role="status">{visible.length} partie{visible.length > 1 ? 's' : ''}</p>
		<ul class="liste">
			{#each visible.slice(0, limit) as p (p.id)}
				<li>
					<a class="papier" href={resolve(`/partie?id=${p.id}`)}>
						<span class="vignette" data-ambiance={themeOf(p.feuille)} data-jeu={p.feuille.id}><Emblem game={p.feuille.id} symbol={p.feuille.symbole} /></span>
						<strong>{p.feuille.nom}</strong>
						<span>{p.statut === 'terminee' ? resultSentence(p) : 'En cours, à reprendre.'}</span>
						<span class="discret">
							{formatDate(p.creeLe)}, {joinNames(p.participants.map((x) => x.nom))}{#if app.account}. {shareName(p.partage)}{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if visible.length > limit}
			<div><button class="btn" type="button" onclick={() => (limit += 30)}>Afficher 30 parties de plus</button></div>
		{/if}
	{:else if matches}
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
