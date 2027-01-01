<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { startWith } from '#lib/domains/draw/model/draw.ts';
	import type { Sheet } from '#lib/domains/games/model/sheet.ts';
	import { loadSheet, themeOf } from '#lib/domains/games/services/catalog.ts';
	import { loadLook } from '#lib/domains/games/services/looks.svelte.ts';
	import { applyTheme } from '#lib/domains/games/services/theme.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { createMatch, lastTable } from '#lib/domains/match/model/play.ts';
	import { buildParticipants, setupError, teamOf, type Teams } from '#lib/domains/match/model/setup.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { startMatch } from '#lib/domains/match/services/start.ts';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import { findDuplicate, visibleCards } from '#lib/domains/players/services/duplicates.ts';
	import type { Share } from '#lib/shared/model/document.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import RaceLauncher from '#lib/domains/draw/components/RaceLauncher.svelte';
	import GameSign from '#lib/domains/games/components/GameSign.svelte';
	import SheetNotes from '#lib/domains/games/components/SheetNotes.svelte';
	import VideoLink from '#lib/domains/games/components/VideoLink.svelte';
	import PlayerPicker from '#lib/domains/match/components/PlayerPicker.svelte';
	import TurnOrder from '#lib/domains/match/components/TurnOrder.svelte';
	import AddPlayer from '#lib/domains/players/components/AddPlayer.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';

	let sheet = $state.raw<Sheet | null>(null);
	let notFound = $state(false);
	let players = $state.raw<Player[]>([]);
	let matches = $state.raw<Match[]>([]);
	/** Chosen ids, in the order of the turn. */
	let chosen = $state.raw<string[]>([]);
	let teams = $state<Teams>({ choices: {}, count: 2 });
	let error = $state('');
	let errorZone = $state<HTMLElement>();
	let adder = $state<AddPlayer>();
	let race = $state<RaceLauncher>();
	const byName = (a: Player, b: Player) => a.nom.localeCompare(b.nom, 'fr');

	/** The button can be touched before loading ends: it waits for it. */
	let loading: Promise<Sheet | null> | undefined;
	onMount(async () => {
		const id = page.url.searchParams.get('jeu') ?? 'feuille-libre';
		try {
			loading = Promise.all([loadSheet(id), loadLook(id)]).then(([f]) => f);
			sheet = await loading;
			notFound = !sheet;
			const store = await app.store();
			const [loadedPlayers, playedMatches] = await Promise.all([store.list('joueur'), listMatches()]);
			matches = playedMatches;
			/* A player may have been added while reading: they stay chosen. */
			players = [...loadedPlayers, ...players.filter((j) => !loadedPlayers.some((x) => x.id === j.id))].sort(byName);

			const requestedIds = page.url.searchParams.get('joueurs')?.split(',') ?? [];
			const cardOf = (x: string) => app.links?.alias[x] ?? x;
			chosen = [...new Set(requestedIds.map(cardOf))].filter((x) => players.some((j) => j.id === x) && !chosen.includes(x)).concat(chosen);
			dismissed = (await store.getSetting<string[]>('distincts')) ?? [];
		} catch (e) {
			console.error(e);
			notFound = !sheet;
		}
	});

	$effect(() => (sheet ? applyTheme(themeOf(sheet), sheet.id) : undefined));

	/** Choice made on screen. Without it, the usual share, even if it is read later. */
	let chosenShare = $state<string | null>(null);
	const usualShare = $derived.by(() => {
		const p = app.defaultShare;
		if (p.type === 'groupe' && app.group(p.id)) return p.id;
		return p.type !== 'appareil' && app.account ? 'compte' : 'appareil';
	});
	const shareWith = $derived(chosenShare ?? usualShare);
	const share = $derived<Share>(
		shareWith === 'appareil'
			? { type: 'appareil' }
			: shareWith === 'compte'
				? { type: 'compte', id: app.account?.id ?? '' }
				: { type: 'groupe', id: shareWith }
	);

	/* All players, one card per person. In a group, its own first; the others join it by playing. */
	const inGroup = (j: Player) =>
		share.type === 'groupe' &&
		players.some((x) => x.partage.type === 'groupe' && x.partage.id === share.id && (app.links?.alias[x.id] ?? x.id) === j.id);
	const offered = $derived(visibleCards(players).sort((a, b) => Number(inGroup(b)) - Number(inGroup(a))));
	let dismissed = $state.raw<string[]>([]);
	const duplicate = $derived(app.links ? findDuplicate(offered, dismissed) : null);
	const selection = $derived(
		chosen.map((id) => offered.find((j) => j.id === id)).filter((j) => j !== undefined)
	);
	/** Offered while nobody is chosen. */
	const lastPlayers = $derived(
		sheet && !selection.length ? lastTable(matches, offered.map((j) => j.id), sheet.joueurs) : []
	);

	function choose(ids: string[]) {
		error = '';
		chosen = ids;
	}
	function addPlayer(j: Player) {
		players = [...players, j].sort(byName);
		choose([...chosen, j.id]);
	}
	function movePlayerUp(i: number) {
		const list = selection.map((j) => j.id);
		[list[i - 1], list[i]] = [list[i]!, list[i - 1]!];
		chosen = list;
	}
	/** The winner goes first. In teams, everyone is first fixed in their own. */
	function keepWinner(winner: number) {
		if (sheet?.mode === 'equipes') teams.choices = Object.fromEntries(selection.map((j, i) => [j.id, teamOf(teams, j.id, i)]));
		chosen = startWith(selection.map((j) => j.id), winner);
	}

	async function begin() {
		sheet ??= (await loading?.catch(() => null)) ?? null;
		if (!sheet) return;
		if (!(await adder?.addPending())) {
			error = '';
			return;
		}
		const participants = buildParticipants(sheet, selection, teams);
		error = setupError(sheet, selection.length, participants);
		if (error) {
			errorZone?.focus();
			return;
		}
		try {
			await app.setSetting('defaultShare', share);
			await startMatch(createMatch(sheet, participants, share));
		} catch (e) {
			console.error(e);
			messages.say("La partie n'a pas pu être enregistrée. Libérez de la place, puis réessayez.");
		}
	}
</script>

<svelte:head><title>{sheet ? `Joueurs pour ${sheet.nom}` : 'Nouvelle partie'}, Marquassin</title></svelte:head>

{#if notFound}
	<div class="stack">
		<h1>Jeu introuvable</h1>
		<p>Cette feuille n'existe pas ou a été supprimée. Choisissez un autre jeu.</p>
		<div><a class="btn primary" href={resolve('/')}>Voir les jeux</a></div>
	</div>
{:else}
	<div class="stack screen">
		<GameSign {sheet} />
		<!-- The place of the link is kept while the sheet is read: what follows does not jump. -->
		{#if sheet}<VideoLink game={sheet} />{:else}<div class="video-slot" aria-hidden="true"></div>{/if}

		{#if app.account}
			<div class="field inside sharing">
				<label for="partage">Enregistrer la partie dans</label>
				<select id="partage" bind:value={() => shareWith, (v) => (chosenShare = v)}>
					<option value="appareil">{shareName({ type: 'appareil' })}</option>
					<option value="compte">{shareName({ type: 'compte', id: '' })}</option>
					{#each app.groups as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
				</select>
			</div>
		{/if}

		<div class="stack table">
		<PlayerPicker {offered} {chosen} {lastPlayers} onChoose={choose} />
		{#if selection.length > 1 && sheet}
			<button class="btn first" type="button" onclick={() => void race?.start()}><Icon name="patte" />Qui commence ?</button>
		{/if}
		{#if duplicate}<p>{duplicate[0].nom} a deux cartes. <a href={resolve('/joueurs')}>Les réunir</a></p>{/if}

		<AddPlayer
			bind:this={adder}
			known={offered}
			beside={selection.length ? selection : offered}
			share={share.type === 'appareil' && app.account ? { type: 'compte', id: app.account.id } : share}
			onAdd={addPlayer}
		/>
		</div>

		{#if selection.length > 1 && sheet}
			<TurnOrder mode={sheet.mode} players={selection} bind:teams onMoveUp={movePlayerUp} />
		{/if}

		<SheetNotes {sheet} />

		<div class="start">
			<p class="error" bind:this={errorZone} tabindex="-1" role="alert">{error}</p>
			<button class="btn primary" type="button" onclick={begin}>
				{selection.length ? `Commencer à ${selection.length}` : 'Commencer'}
			</button>
		</div>
	</div>
{/if}

<RaceLauncher bind:this={race} players={selection} onKeep={keepWinner} />

<style>
	.video-slot {
		height: var(--touch-size);
	}
	:global([data-no-video]) .video-slot {
		display: none;
	}
	.sharing {
		max-width: 34rem;
	}
	/* Next to the title: visible without scrolling, even with eight players. */
	.table {
		position: relative;
	}
	.first {
		position: absolute;
		top: 0;
		right: 0;
	}
	@media (min-width: 48rem) {
		.first {
			right: auto;
			left: 8rem;
		}
	}
	@media (max-width: 20.5rem) {
		.first {
			position: static;
		}
	}
	/* The sticky button never covers the element that has focus. */
	:global(html:has(.start)) {
		scroll-padding-bottom: calc(var(--bar) + 6.5rem);
	}
	.start {
		position: sticky;
		bottom: calc(var(--bar) + env(safe-area-inset-bottom));
		margin-inline: calc(-1 * var(--gutter));
		padding: 1.5rem var(--gutter) 0.75rem;
		background: linear-gradient(transparent, var(--mat) 1.5rem);
	}
	.start .btn {
		width: 100%;
		max-width: 34rem;
		min-height: 3.75rem;
		border-radius: var(--r2);
		font-size: 1.2rem;
	}
	.start .error:not(:empty) {
		padding-bottom: 0.5rem;
	}
	@media (min-width: 48rem) {
		.start {
			bottom: 0;
			max-width: 34rem;
			margin-inline: 0;
			padding-inline: 0;
		}
	}
	@media (max-height: 26rem) {
		.start {
			position: static;
		}
	}
</style>
