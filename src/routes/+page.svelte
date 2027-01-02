<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { catalogEntry, type CatalogEntry } from '#lib/domains/games/model/catalog-entry.ts';
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { search } from '#lib/domains/games/model/search.ts';
	import { themeOf } from '#lib/domains/games/services/catalog.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { replay } from '#lib/domains/match/services/start.ts';
	import { catalogue } from '#lib/generated/catalogue.ts';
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
	let sort = $state<'tous' | 'favorites' | 'recents'>('tous');
	/**
	 * The page is written with the first games only, and receives the others once it is usable.
	 * Reloaded, or coming from another screen, it has them all at once: it goes back to where it was.
	 */
	const FIRST = 24;
	const firstVisit = () =>
		document.querySelector('.games') && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate';
	let limit = $state(typeof document === 'undefined' || firstVisit() ? FIRST : Infinity);

	const ongoing = $derived(matches.filter((p) => p.status === 'in-progress'));
	const last = $derived(matches.find((p) => p.status === 'finished'));
	const recent = $derived([...new Set(matches.map((p) => p.sheet.id))].slice(0, 8));
	/** Recent games, then favourites. Read once: touching a star does not move the page. */
	let yours = $state.raw<CatalogEntry[]>([]);

	const games = $derived.by(() => {
		const known = new Set(catalogue.map((j) => j.id));
		const list = search([...catalogue, ...custom.filter((p) => !known.has(p.id))], query).filter((j) => {
			return (
				(!shownCount || (j.players.min <= shownCount && shownCount <= j.players.max)) &&
				(sort !== 'favorites' || app.favorites.includes(j.id)) &&
				(sort !== 'recents' || recent.includes(j.id))
			);
		});
		return sort === 'recents' && !query.trim()
			? list.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id))
			: list;
	});

	const visible = $derived(query.trim() || shownCount || sort !== 'tous' ? games : games.slice(0, limit));

	function showTheOthers() {
		if (limit === Infinity) return;
		/* Safari has no idle callback. */
		const idle = 'requestIdleCallback' in window;
		let timer = 0;
		const later = (run: () => void) => (timer = idle ? requestIdleCallback(run, { timeout: 1000 }) : Number(setTimeout(run, 50)));
		const more = () => {
			limit = limit + 60 < games.length ? limit + 60 : Infinity;
			if (limit !== Infinity) later(more);
		};
		later(more);
		return () => (idle ? cancelIdleCallback(timer) : clearTimeout(timer));
	}

	async function load() {
		const store = await app.store();
		const [p, f] = await Promise.all([store.list('match'), store.list('sheet')]);
		matches = p;
		custom = f.map((x) => catalogEntry(x.sheet));
		const all = [...catalogue, ...custom];
		const list = [...new Set([...recent, ...app.favorites])].flatMap((id) => all.find((j) => j.id === id) ?? []).slice(0, 4);
		/* Useless if they are all already offered just above. */
		yours = list.every((j) => j.id === ongoing[0]?.sheet.id || j.id === last?.sheet.id) ? [] : list;
		const skeleton = [ongoing.length && 'resume', last && 'replay', yours.length && `games${yours.length > 2 ? 2 : 1}`].filter(Boolean).join(' ');
		localSetting('home', skeleton);
		document.documentElement.dataset.home = skeleton;
	}
	onMount(showTheOthers);
	/* A reload puts the page back in its place before the list is complete: this does it again after. */
	onMount(() => {
		const PLACE = 'library-place';
		const remember = () => {
			try {
				sessionStorage.setItem(PLACE, String(scrollY));
			} catch {
				/* Storage blocked: a reload starts from the top of the list. */
			}
		};
		try {
			const place = Number(sessionStorage.getItem(PLACE));
			sessionStorage.removeItem(PLACE);
			if (limit === Infinity && place > scrollY) scrollTo(0, place);
		} catch {
			/* Same. */
		}
		addEventListener('pagehide', remember);
		return () => removeEventListener('pagehide', remember);
	});
	onMount(() => {
		load().catch(console.error);
		return onDocumentChange(() => void load());
	});

	const names = (p: Match) => joinNames(p.participants.filter((x) => !x.removed).map((x) => x.name));
</script>

<svelte:head><title>Jouer, Marquassin</title></svelte:head>

<div class="stack screen">
	<h1>À quoi jouez-vous ?</h1>

	<div class="next-part">
	<div class="resume">
		{#if ongoing[0]}
			{const p = $derived(ongoing[0])}
			<a class="slate" data-mood={themeOf(p.sheet)} data-game={p.sheet.id} href={resolve(`/partie?id=${p.id}`)}>
				<span class="box"><Cover game={p.sheet.id} symbol={p.sheet.symbol} /></span>
				<span class="text">
					<strong>Reprendre {p.sheet.name}</strong>
					<span class="two-lines">{names(p)}</span>
					<span class="one-line chalk-2">
						{#if ongoing.length > 1}
							{roundName(p.sheet, p.position.round)}, et {ongoing.length - 1} autre{ongoing.length > 2 ? 's' : ''} en cours
						{:else}
							{p.sheet.rounds === 1 ? 'Partie en cours' : roundName(p.sheet, p.position.round)}
						{/if}
					</span>
				</span>
			</a>
		{/if}
	</div>
	<div class="replay">
		{#if last}
			{const p = $derived(last)}
			<button class="btn" type="button" onclick={() => replay(p)}>
				<span class="thumbnail" data-mood={themeOf(p.sheet)} data-game={p.sheet.id}><Emblem game={p.sheet.id} symbol={p.sheet.symbol} /></span>
				<span class="text"><strong class="one-line">Rejouer à {p.sheet.name}</strong> <span class="one-line quiet">avec {names(p)}</span></span>
				<Icon name="replay" />
			</button>
		{/if}
	</div>

	</div>

	<div class="stack search">
	<form class="filters" role="search" onsubmit={(e) => e.preventDefault()}>
		<div class="field inside">
			<label for="recherche">Chercher un jeu</label>
			<input id="recherche" type="search" autocomplete="off" bind:value={query} />
		</div>
		<div class="field inside">
			<label for="nombre">Joueurs</label>
			<select id="nombre" bind:value={shownCount}>
				<option value={0}>Tous</option>
				{#each { length: 12 }, i}<option value={i + 1}>{i + 1}</option>{/each}
			</select>
		</div>
	</form>
	<div class="shortcuts">
		<a class="btn" href={resolve('/nouvelle?jeu=feuille-libre')}><Icon name="pencil" />Feuille libre</a>
		<a class="btn" href={resolve('/tirage')}><Icon name="die" />Tirer au sort</a>
	</div>
	</div>

	{#if !query.trim() && !shownCount}
		<div class="games-slot">
			{#if yours.length}
				<section class="stack tight your-games" aria-labelledby="vos">
					<h2 id="vos">Vos jeux</h2>
					<ul>
						{#each yours as game (game.id)}
							<li><a class="paper" href={resolve(`/nouvelle?jeu=${game.id}`)}><span class="thumbnail" data-mood={game.theme ?? 'table'} data-game={game.id}><Emblem game={game.id} symbol={game.symbol} /></span><span class="two-lines">{game.name}</span></a></li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
		<Install />
	{/if}

	<section class="stack" aria-labelledby="jeux">
		<div class="line games-title">
			<h2 id="jeux">Bibliothèque</h2>
			<fieldset class="segments">
				<legend class="sr">Jeux affichés</legend>
				{#each [['tous', 'Tous'], ['favorites', 'Favoris'], ['recents', 'Récents']] as const as [v, l] (v)}
					<label class="toggle">
						<input type="radio" name="tri" value={v} bind:group={sort} /><span>{l}</span>
					</label>
				{/each}
			</fieldset>
		</div>
		<p class="sr" role="status">{games.length} {games.length > 1 ? 'jeux affichés' : 'jeu affiché'}</p>
		{#if games.length}
			<!-- With a keyboard, the next game must be there before the focus gets to the end. -->
			<ul class="games" onfocusin={() => (limit = Infinity)}>
				{#each visible as game (game.id)}<GameRow {game} />{/each}
			</ul>
		{:else}
			<div class="paper stack tight">
				{#if sort === 'favorites' && !app.favorites.length}
					<p>Aucun favori. Touchez l'étoile d'un jeu pour le retrouver ici.</p>
				{:else if sort === 'recents' && !recent.length}
					<p>Aucune partie jouée. Choisissez un jeu dans « Tous » pour commencer.</p>
				{:else}
					<Boar pose="searching" />
					<p>Aucun jeu ne correspond. Comptez avec la feuille libre, ou demandez-nous ce jeu.</p>
					<div class="line">
						<a class="btn primary" href={resolve('/nouvelle?jeu=feuille-libre')}>Ouvrir la feuille libre</a>
						<a class="btn" href={resolve(`/demander?jeu=${encodeURIComponent(query.trim().slice(0, 80))}`)}>Demander ce jeu</a>
						<a class="btn" href={resolve('/feuilles')}>Créer une feuille</a>
					</div>
				{/if}
			</div>
		{/if}
	</section>
</div>

<style>
	.next-part {
		display: grid;
		gap: 0.75rem;
	}
	.next-part:not(:has(.slate, .btn)) {
		display: none;
	}
	:global(:is([data-home~='resume'], [data-home~='replay'])) .next-part {
		display: grid;
	}
	.slate {
		display: grid;
		grid-template-columns: minmax(6.5rem, 38%) minmax(0, 1fr);
		align-items: center;
		gap: 1rem;
		height: 100%;
		padding: 0.75rem;
		text-decoration: none;
	}
	.slate:hover strong {
		text-decoration: underline;
	}
	.slate strong {
		font-size: 1.2rem;
		font-weight: 780;
		letter-spacing: -0.01em;
		line-height: 1.15;
	}
	.text {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
		line-height: 1.3;
	}
	.chalk-2 {
		color: var(--chalk-2);
	}
	.one-line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.two-lines {
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.replay .btn {
		width: 100%;
		height: 100%;
		min-height: 5rem;
		gap: 0.75rem;
		padding: 0.75rem 1.25rem 0.75rem 0.75rem;
		background: var(--paper);
		border-radius: var(--r3);
		text-align: left;
		font-weight: 400;
	}
	.replay strong {
		font-weight: 700;
	}
	.replay .text {
		flex: 1;
	}
	/* Heights reserved before the database is read: the home page does not jump. */
	:global([data-home~='resume']) .resume {
		min-height: 8.5rem;
	}
	:global([data-home~='replay']) .replay {
		min-height: 5rem;
	}
	.resume:empty,
	.replay:empty {
		display: none;
	}
	:global([data-home~='resume']) .resume:empty,
	:global([data-home~='replay']) .replay:empty {
		display: block;
	}
	.filters {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(5.5rem, auto);
		gap: 0.75rem;
	}
	.search {
		gap: 0.75rem;
	}
	.shortcuts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr));
		gap: 0.75rem;
		max-width: 34rem;
	}
	.shortcuts .btn {
		padding-inline: 0.5rem;
	}
	.games-title {
		justify-content: space-between;
	}
	.your-games ul {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	.your-games a {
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
	.your-games a:hover {
		text-decoration: underline;
	}
	.your-games .thumbnail {
		width: 3rem;
		height: 3rem;
		border-radius: 0.7rem;
	}
	/* Height kept, as for the match to resume. Title, then one or two rows. */
	:global([data-home~='games1']) .games-slot {
		min-height: 5.75rem;
	}
	:global([data-home~='games2']) .games-slot {
		min-height: 10rem;
	}
	:global(html:not([data-home*='games'])) .games-slot:empty {
		display: none;
	}
	.games {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(9rem, 100%), 1fr));
		gap: 1.25rem 0.875rem;
	}
	@media (min-width: 48rem) {
		.next-part {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.slate {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
		.replay .thumbnail {
			width: 5rem;
			height: 5rem;
		}
		.filters {
			grid-template-columns: minmax(0, 25.25rem) 8rem;
		}
		.your-games ul {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		:global([data-home*='games']) .games-slot {
			min-height: 5.75rem;
		}
		.games {
			grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
			gap: 1.75rem 1.25rem;
		}
	}
</style>
