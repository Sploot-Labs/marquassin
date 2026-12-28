<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { computeStatistics } from '#lib/domains/stats/model/stats.ts';
	import { catalogue } from '#lib/jeux/catalogue.ts';
	import { formatDate, formatNumber, joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';
	import Emblem from '#lib/domains/games/components/Emblem.svelte';
	import Ranking from '#lib/domains/stats/components/Ranking.svelte';

	let matches = $state.raw<Match[] | null>(null);
	let game = $state('');
	let player = $state('');
	const load = async () => {
		matches = await listMatches();
	};
	onMount(() => {
		load().catch(console.error);
		return onDocumentChange((t) => t === 'partie' && void load());
	});
	const stats = $derived(computeStatistics(matches ?? []));
	const selected = $derived(
		(matches ?? []).filter(
			(p) =>
				(!game || p.feuille.id === game) &&
				(!player || p.participants.some((x) => !x.retire && x.joueurs.some((j) => j.id === player)))
		)
	);
	const s = $derived(computeStatistics(selected));
	/** The most recent look of each person. */
	const appearances = $derived(
		new Map(
			(matches ?? [])
				.toSorted((a, b) => a.creeLe - b.creeLe)
				.flatMap((p) => p.participants.filter((x) => x.joueurs.length === 1).map((x) => [x.joueurs[0]!.id, { couleur: x.couleur, symbole: x.symbole }] as const))
		)
	);
	const playerName = $derived(stats.joueurs.find((j) => j.id === player)?.nom);
</script>

<svelte:head><title>Statistiques, Marquassin</title></svelte:head>
<div class="pile ecran">
	<h1>Statistiques</h1>
	{#if app.links?.proches.length}<p>Ces chiffres viennent des parties que vous pouvez ouvrir. Pour toutes celles d'un proche, touchez sa carte dans Joueurs.</p>{/if}
	{#if stats.parties}
		<div class="rang">
			<div class="champ dedans">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={game}>
					<option value="">Tous</option>
					{#each stats.jeux as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
			<div class="champ dedans">
				<label for="joueur">Avec</label>
				<select id="joueur" bind:value={player}>
					<option value="">Tout le monde</option>
					{#each stats.joueurs as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
		</div>
		<p role="status">{s.parties} partie{s.parties > 1 ? 's' : ''} terminée{s.parties > 1 ? 's' : ''}{playerName ? ` avec ${playerName}` : ''}.</p>
		{#if s.parties}
			<section class="pile serre" aria-labelledby="qui">
				<h2 id="qui">Par joueur</h2>
				<Ranking lines={s.joueurs} caption="Classement des joueurs" {appearances} />
			</section>
			<section class="pile serre" aria-labelledby="jeux">
				<h2 id="jeux">Par jeu</h2>
				<ul class="jeux">
					{#each s.jeux as j (j.id)}
						<li class="papier">
							{const e = $derived(catalogue.find((x) => x.id === j.id))}
							<div class="titre">
								<span class="vignette" data-ambiance={e?.ambiance ?? 'table'} data-jeu={j.id}><Emblem game={j.id} symbol={e?.symbole ?? 'crayon'} /></span>
								<h3>{j.nom}</h3>
							</div>
							<dl>
								<div><dt>Parties</dt><dd class="chiffres">{j.parties}</dd></div>
								<div><dt>Score moyen</dt><dd class="chiffres">{j.moyenne === null ? 'aucun' : formatNumber(j.moyenne)}</dd></div>
								<div><dt>Record{j.sens === 'plus-bas' ? ' (le plus bas)' : ''}</dt><dd class="chiffres">{j.record ? formatNumber(j.record.score) : 'aucun'}</dd></div>
							</dl>
							{#if j.record}<p class="discret">Par {joinNames(j.record.joueurs)}, {formatDate(j.record.le)}</p>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}<p>Aucune partie ne correspond. Changez le jeu ou le joueur.</p>{/if}
	{:else if matches}
		<p>Terminez une première partie pour voir apparaître les records et le classement.</p>
		<div><a class="btn principal" href={resolve('/')}>Choisir un jeu</a></div>
	{:else}<p>Lecture des parties…</p>{/if}
</div>

<style>
	.rang .champ {
		flex: 1 1 9rem;
		max-width: 18rem;
	}
	.jeux {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
	}
	.titre {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	dl {
		margin: 0.75rem 0 0.5rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 750;
	}
</style>
