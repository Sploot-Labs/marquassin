<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { computeStatistics } from '#lib/domains/stats/model/stats.ts';
	import { catalogue } from '#lib/generated/catalogue.ts';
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
		return onDocumentChange((t) => t === 'match' && void load());
	});
	const stats = $derived(computeStatistics(matches ?? []));
	const selected = $derived(
		(matches ?? []).filter(
			(p) =>
				(!game || p.sheet.id === game) &&
				(!player || p.participants.some((x) => !x.removed && x.players.some((j) => j.id === player)))
		)
	);
	const s = $derived(computeStatistics(selected));
	/** The most recent look of each person. */
	const appearances = $derived(
		new Map(
			(matches ?? [])
				.toSorted((a, b) => a.createdAt - b.createdAt)
				.flatMap((p) => p.participants.filter((x) => x.players.length === 1).map((x) => [x.players[0]!.id, { color: x.color, symbol: x.symbol }] as const))
		)
	);
	const playerName = $derived(stats.players.find((j) => j.id === player)?.name);
</script>

<svelte:head><title>Statistiques, Marquassin</title></svelte:head>
<div class="stack screen">
	<h1>Statistiques</h1>
	{#if app.links?.relatives.length}<p>Ces chiffres viennent des parties que vous pouvez ouvrir. Pour toutes celles d'un proche, touchez sa carte dans Joueurs.</p>{/if}
	{#if stats.matches}
		<div class="line">
			<div class="field inside">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={game}>
					<option value="">Tous</option>
					{#each stats.games as j (j.id)}<option value={j.id}>{j.name}</option>{/each}
				</select>
			</div>
			<div class="field inside">
				<label for="joueur">Avec</label>
				<select id="joueur" bind:value={player}>
					<option value="">Tout le monde</option>
					{#each stats.players as j (j.id)}<option value={j.id}>{j.name}</option>{/each}
				</select>
			</div>
		</div>
		<p role="status">{s.matches} partie{s.matches > 1 ? 's' : ''} terminée{s.matches > 1 ? 's' : ''}{playerName ? ` avec ${playerName}` : ''}.</p>
		{#if s.matches}
			<section class="stack tight" aria-labelledby="qui">
				<h2 id="qui">Par joueur</h2>
				<Ranking lines={s.players} caption="Classement des joueurs" {appearances} />
			</section>
			<section class="stack tight" aria-labelledby="jeux">
				<h2 id="jeux">Par jeu</h2>
				<ul class="games">
					{#each s.games as j (j.id)}
						<li class="paper">
							{const e = $derived(catalogue.find((x) => x.id === j.id))}
							<div class="title">
								<span class="thumbnail" data-mood={e?.theme ?? 'table'} data-game={j.id}><Emblem game={j.id} symbol={e?.symbol ?? 'pencil'} /></span>
								<h3>{j.name}</h3>
							</div>
							<dl>
								<div><dt>Parties</dt><dd class="digits">{j.matches}</dd></div>
								<div><dt>Score moyen</dt><dd class="digits">{j.average === null ? 'aucun' : formatNumber(j.average)}</dd></div>
								<div><dt>Record{j.direction === 'lowest' ? ' (le plus bas)' : ''}</dt><dd class="digits">{j.record ? formatNumber(j.record.score) : 'aucun'}</dd></div>
							</dl>
							{#if j.record}<p class="quiet">Par {joinNames(j.record.players)}, {formatDate(j.record.le)}</p>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}<p>Aucune partie ne correspond. Changez le jeu ou le joueur.</p>{/if}
	{:else if matches}
		<p>Terminez une première partie pour voir apparaître les records et le classement.</p>
		<div><a class="btn primary" href={resolve('/')}>Choisir un jeu</a></div>
	{:else}<p>Lecture des parties…</p>{/if}
</div>

<style>
	.line .field {
		flex: 1 1 9rem;
		max-width: 18rem;
	}
	.games {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
	}
	.title {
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
