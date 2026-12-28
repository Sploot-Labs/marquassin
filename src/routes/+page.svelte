<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { catalogEntry, type CatalogEntry } from '#lib/domains/games/model/catalog-entry.ts';
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { search } from '#lib/domains/games/model/search.ts';
	import { themeOf } from '#lib/domains/games/services/catalog.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { replay } from '#lib/domains/match/services/start.ts';
	import { catalogue } from '#lib/jeux/catalogue.ts';
	import { joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import Cover from '#lib/domains/games/components/Cover.svelte';
	import Emblem from '#lib/domains/games/components/Emblem.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Install from '#lib/shared/components/Install.svelte';
	import GameRow from '#lib/domains/games/components/GameRow.svelte';
	import Boar from '#lib/shared/components/Boar.svelte';

	let matches = $state.raw<Match[]>([]);
	let custom = $state.raw<CatalogEntry[]>([]);
	let query = $state('');
	let shownCount = $state(0);
	let sort = $state<'tous' | 'favoris' | 'recents'>('tous');

	const ongoing = $derived(matches.filter((p) => p.statut === 'en-cours'));
	const last = $derived(matches.find((p) => p.statut === 'terminee'));
	const recent = $derived([...new Set(matches.map((p) => p.feuille.id))].slice(0, 8));
	/** Recent games, then favourites. Read once: touching a star does not move the page. */
	let yours = $state.raw<CatalogEntry[]>([]);

	const games = $derived.by(() => {
		const known = new Set(catalogue.map((j) => j.id));
		const list = search([...catalogue, ...custom.filter((p) => !known.has(p.id))], query).filter((j) => {
			return (
				(!shownCount || (j.joueurs.min <= shownCount && shownCount <= j.joueurs.max)) &&
				(sort !== 'favoris' || app.favorites.includes(j.id)) &&
				(sort !== 'recents' || recent.includes(j.id))
			);
		});
		return sort === 'recents' && !query.trim()
			? list.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id))
			: list;
	});

	async function load() {
		const store = await app.store();
		const [p, f] = await Promise.all([store.list('partie'), store.list('feuille')]);
		matches = p;
		custom = f.map((x) => catalogEntry(x.feuille));
		const all = [...catalogue, ...custom];
		const list = [...new Set([...recent, ...app.favorites])].flatMap((id) => all.find((j) => j.id === id) ?? []).slice(0, 4);
		/* Useless if they are all already offered just above. */
		yours = list.every((j) => j.id === ongoing[0]?.feuille.id || j.id === last?.feuille.id) ? [] : list;
		const skeleton = [ongoing.length && 'reprise', last && 'rejouer', yours.length && `jeux${yours.length > 2 ? 2 : 1}`].filter(Boolean).join(' ');
		localSetting('accueil', skeleton);
		document.documentElement.dataset.accueil = skeleton;
	}
	onMount(() => {
		load().catch(console.error);
		return onDocumentChange(() => void load());
	});

	const names = (p: Match) => joinNames(p.participants.filter((x) => !x.retire).map((x) => x.nom));
</script>

<svelte:head><title>Jouer, Marquassin</title></svelte:head>

<div class="pile ecran">
	<h1>À quoi jouez-vous ?</h1>

	<div class="suite">
	<div class="reprendre">
		{#if ongoing[0]}
			{const p = $derived(ongoing[0])}
			<a class="ardoise" data-ambiance={themeOf(p.feuille)} data-jeu={p.feuille.id} href={resolve(`/partie?id=${p.id}`)}>
				<span class="boite"><Cover game={p.feuille.id} symbol={p.feuille.symbole} /></span>
				<span class="texte">
					<strong>Reprendre {p.feuille.nom}</strong>
					<span class="deux-lignes">{names(p)}</span>
					<span class="une-ligne craie-2">
						{#if ongoing.length > 1}
							{roundName(p.feuille, p.position.manche)}, et {ongoing.length - 1} autre{ongoing.length > 2 ? 's' : ''} en cours
						{:else}
							{p.feuille.manches === 1 ? 'Partie en cours' : roundName(p.feuille, p.position.manche)}
						{/if}
					</span>
				</span>
			</a>
		{/if}
	</div>
	<div class="rejouer">
		{#if last}
			{const p = $derived(last)}
			<button class="btn" type="button" onclick={() => replay(p)}>
				<span class="vignette" data-ambiance={themeOf(p.feuille)} data-jeu={p.feuille.id}><Emblem game={p.feuille.id} symbol={p.feuille.symbole} /></span>
				<span class="texte"><strong class="une-ligne">Rejouer à {p.feuille.nom}</strong> <span class="une-ligne discret">avec {names(p)}</span></span>
				<Icon name="rejouer" />
			</button>
		{/if}
	</div>

	</div>

	<div class="pile chercher">
	<form class="filtres" role="search" onsubmit={(e) => e.preventDefault()}>
		<div class="champ dedans">
			<label for="recherche">Chercher un jeu</label>
			<input id="recherche" type="search" autocomplete="off" bind:value={query} />
		</div>
		<div class="champ dedans">
			<label for="nombre">Joueurs</label>
			<select id="nombre" bind:value={shownCount}>
				<option value={0}>Tous</option>
				{#each { length: 12 }, i}<option value={i + 1}>{i + 1}</option>{/each}
			</select>
		</div>
	</form>
	<div class="raccourcis">
		<a class="btn" href={resolve('/nouvelle?jeu=feuille-libre')}><Icon name="crayon" />Feuille libre</a>
		<a class="btn" href={resolve('/tirage')}><Icon name="de" />Tirer au sort</a>
	</div>
	</div>

	{#if !query.trim() && !shownCount}
		<div class="place-jeux">
			{#if yours.length}
				<section class="pile serre vos-jeux" aria-labelledby="vos">
					<h2 id="vos">Vos jeux</h2>
					<ul>
						{#each yours as game (game.id)}
							<li><a class="papier" href={resolve(`/nouvelle?jeu=${game.id}`)}><span class="vignette" data-ambiance={game.ambiance ?? 'table'} data-jeu={game.id}><Emblem game={game.id} symbol={game.symbole} /></span><span class="deux-lignes">{game.nom}</span></a></li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
		<Install />
	{/if}

	<section class="pile" aria-labelledby="jeux">
		<div class="rang titre-jeux">
			<h2 id="jeux">Bibliothèque</h2>
			<fieldset class="segments">
				<legend class="sr">Jeux affichés</legend>
				{#each [['tous', 'Tous'], ['favoris', 'Favoris'], ['recents', 'Récents']] as const as [v, l] (v)}
					<label class="bascule">
						<input type="radio" name="tri" value={v} bind:group={sort} /><span>{l}</span>
					</label>
				{/each}
			</fieldset>
		</div>
		<p class="sr" role="status">{games.length} {games.length > 1 ? 'jeux affichés' : 'jeu affiché'}</p>
		{#if games.length}
			<ul class="jeux">
				{#each games as game (game.id)}<GameRow {game} />{/each}
			</ul>
		{:else}
			<div class="papier pile serre">
				{#if sort === 'favoris' && !app.favorites.length}
					<p>Aucun favori. Touchez l'étoile d'un jeu pour le retrouver ici.</p>
				{:else if sort === 'recents' && !recent.length}
					<p>Aucune partie jouée. Choisissez un jeu dans « Tous » pour commencer.</p>
				{:else}
					<Boar pose="cherche" />
					<p>Aucun jeu ne correspond. Comptez avec la feuille libre, ou demandez-nous ce jeu.</p>
					<div class="rang">
						<a class="btn principal" href={resolve('/nouvelle?jeu=feuille-libre')}>Ouvrir la feuille libre</a>
						<a class="btn" href={resolve(`/demander?jeu=${encodeURIComponent(query.trim().slice(0, 80))}`)}>Demander ce jeu</a>
						<a class="btn" href={resolve('/feuilles')}>Créer une feuille</a>
					</div>
				{/if}
			</div>
		{/if}
	</section>
</div>

<style>
	.suite {
		display: grid;
		gap: 0.75rem;
	}
	.suite:not(:has(.ardoise, .btn)) {
		display: none;
	}
	:global(:is([data-accueil~='reprise'], [data-accueil~='rejouer'])) .suite {
		display: grid;
	}
	.ardoise {
		display: grid;
		grid-template-columns: minmax(6.5rem, 38%) minmax(0, 1fr);
		align-items: center;
		gap: 1rem;
		height: 100%;
		padding: 0.75rem;
		text-decoration: none;
	}
	.ardoise:hover strong {
		text-decoration: underline;
	}
	.ardoise strong {
		font-size: 1.2rem;
		font-weight: 780;
		letter-spacing: -0.01em;
		line-height: 1.15;
	}
	.texte {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
		line-height: 1.3;
	}
	.craie-2 {
		color: var(--craie-2);
	}
	.une-ligne {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.deux-lignes {
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.rejouer .btn {
		width: 100%;
		height: 100%;
		min-height: 5rem;
		gap: 0.75rem;
		padding: 0.75rem 1.25rem 0.75rem 0.75rem;
		background: var(--papier);
		border-radius: var(--r3);
		text-align: left;
		font-weight: 400;
	}
	.rejouer strong {
		font-weight: 700;
	}
	.rejouer .texte {
		flex: 1;
	}
	/* Heights reserved before the database is read: the home page does not jump. */
	:global([data-accueil~='reprise']) .reprendre {
		min-height: 8.5rem;
	}
	:global([data-accueil~='rejouer']) .rejouer {
		min-height: 5rem;
	}
	.reprendre:empty,
	.rejouer:empty {
		display: none;
	}
	:global([data-accueil~='reprise']) .reprendre:empty,
	:global([data-accueil~='rejouer']) .rejouer:empty {
		display: block;
	}
	.filtres {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(5.5rem, auto);
		gap: 0.75rem;
	}
	.chercher {
		gap: 0.75rem;
	}
	.raccourcis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr));
		gap: 0.75rem;
		max-width: 34rem;
	}
	.raccourcis .btn {
		padding-inline: 0.5rem;
	}
	.titre-jeux {
		justify-content: space-between;
	}
	.vos-jeux ul {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	.vos-jeux a {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0.5rem;
		min-height: 3.75rem;
		padding: 0.375rem;
		font-size: 0.9375rem;
		font-weight: 700;
		line-height: 1.15;
		text-decoration: none;
	}
	.vos-jeux a:hover {
		text-decoration: underline;
	}
	.vos-jeux .vignette {
		width: 3rem;
		height: 3rem;
		border-radius: 0.7rem;
	}
	/* Height kept, as for the match to resume. Title, then one or two rows. */
	:global([data-accueil~='jeux1']) .place-jeux {
		min-height: 5.75rem;
	}
	:global([data-accueil~='jeux2']) .place-jeux {
		min-height: 10rem;
	}
	:global(html:not([data-accueil*='jeux'])) .place-jeux:empty {
		display: none;
	}
	.jeux {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(9rem, 100%), 1fr));
		gap: 1.25rem 0.875rem;
	}
	@media (min-width: 48rem) {
		.suite {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.ardoise {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
		.rejouer .vignette {
			width: 5rem;
			height: 5rem;
		}
		.filtres {
			grid-template-columns: minmax(0, 25.25rem) 8rem;
		}
		.vos-jeux ul {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		:global([data-accueil*='jeux']) .place-jeux {
			min-height: 5.75rem;
		}
		.jeux {
			grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
			gap: 1.75rem 1.25rem;
		}
	}
</style>
