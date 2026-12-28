<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { startWith } from '#lib/domains/draw/model/draw.ts';
	import type { Sheet } from '#lib/domains/games/model/sheet.ts';
	import { artworkOf } from '#lib/domains/games/services/artwork.ts';
	import { loadSheet, themeOf } from '#lib/domains/games/services/catalog.ts';
	import { applyTheme } from '#lib/domains/games/services/theme.ts';
	import type { Match, Participant } from '#lib/domains/match/model/match.ts';
	import { createMatch, lastTable } from '#lib/domains/match/model/play.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { startMatch } from '#lib/domains/match/services/start.ts';
	import { newPlayer, pickAppearance } from '#lib/domains/players/model/appearance.ts';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import { findDuplicate, visibleCards } from '#lib/domains/players/services/duplicates.ts';
	import type { Share } from '#lib/shared/model/document.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import GameSign from '#lib/domains/games/components/GameSign.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Token from '#lib/domains/players/components/Token.svelte';
	import VideoLink from '#lib/domains/games/components/VideoLink.svelte';

	let sheet = $state.raw<Sheet | null>(null);
	const artwork = $derived(sheet && artworkOf(sheet.id));
	let notFound = $state(false);
	let players = $state.raw<Player[]>([]);
	let matches = $state.raw<Match[]>([]);
	/** Chosen ids, in the order of the turn. */
	let chosen = $state.raw<string[]>([]);
	let name = $state('');
	let nameError = $state('');
	let error = $state('');
	/** Choice made on screen. Without it, the usual share, even if it is read later. */
	let chosenShare = $state<string | null>(null);
	const usualShare = $derived.by(() => {
		const p = app.defaultShare;
		if (p.type === 'groupe' && app.group(p.id)) return p.id;
		return p.type !== 'appareil' && app.account ? 'compte' : 'appareil';
	});
	const shareWith = $derived(chosenShare ?? usualShare);
	let teams = $state<Record<string, number>>({});
	let teamCount = $state(2);
	/** The chosen team, otherwise each in turn. A choice that no longer exists does not count. */
	const teamOf = (j: Player, i: number) => {
		const e = teams[j.id];
		return e !== undefined && e < teamCount ? e : i % teamCount;
	};
	let errorZone = $state<HTMLElement>();
	let nameInput = $state<HTMLInputElement>();

	/** The button can be touched before loading ends: it waits for it. */
	let loading: Promise<Sheet | null> | undefined;
	/** Before that, the browser would send the form itself: the page would reload without the written name. */
	let ready = $state(false);
	onMount(async () => {
		ready = true;
		const id = page.url.searchParams.get('jeu') ?? 'feuille-libre';
		try {
			loading = loadSheet(id);
			sheet = await loading;
			notFound = !sheet;
			const store = await app.store();
			const [loadedPlayers, playedMatches] = await Promise.all([store.list('joueur'), listMatches()]);
			matches = playedMatches;
			/* A player may have been added while reading: they stay chosen. */
			players = [...loadedPlayers, ...players.filter((j) => !loadedPlayers.some((x) => x.id === j.id))].sort((a, b) =>
				a.nom.localeCompare(b.nom, 'fr')
			);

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
	const nameOf = (id: string) => offered.find((j) => j.id === id)?.nom ?? '';

	function togglePlayer(id: string) {
		error = '';
		chosen = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
	}
	function movePlayerUp(i: number) {
		const list = selection.map((j) => j.id);
		[list[i - 1], list[i]] = [list[i]!, list[i - 1]!];
		chosen = list;
	}

	let RaceComponent = $state.raw<typeof import('#lib/domains/draw/components/Race.svelte').default | null>(null);
	let raceOpen = $state(false);
	async function drawFirst() {
		try {
			RaceComponent = (await import('#lib/domains/draw/components/Race.svelte')).default;
			raceOpen = true;
		} catch {
			messages.say('Pas de réseau. Réessayez une fois connecté.');
		}
	}
	/** The winner goes first. In teams, everyone is first fixed in their own. */
	function keepWinner(winner: number) {
		if (sheet?.mode === 'equipes') teams = Object.fromEntries(selection.map((j, i) => [j.id, teamOf(j, i)]));
		chosen = startWith(selection.map((j) => j.id), winner);
	}

	/** A second touch while saving would add the player twice. */
	let adding = false;
	/** Adds the name written in the input. False if nothing was added. */
	async function addPlayer(): Promise<boolean> {
		if (adding) return false;
		const trimmed = name.trim();
		if (!trimmed) {
			nameError = 'Écrivez un nom, par exemple « Zoé ».';
			return false;
		}
		if (offered.some((j) => j.nom.toLowerCase() === trimmed.toLowerCase())) {
			nameError = `« ${trimmed} » existe déjà. Choisissez un autre nom, ou touchez ce joueur dans la liste.`;
			return false;
		}
		const p: Share =
			share.type === 'appareil' && app.account ? { type: 'compte', id: app.account.id } : share;
		const j = newPlayer(trimmed, selection.length ? selection : offered, newId(), p);
		adding = true;
		try {
			await (await app.store()).save('joueur', j);
		} catch (x) {
			console.error(x);
			nameError = "Le joueur n'a pas pu être enregistré. Libérez de la place, puis réessayez.";
			return false;
		} finally {
			adding = false;
		}
		players = [...players, j].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
		chosen = [...chosen, j.id];
		name = '';
		nameError = '';
		error = '';
		return true;
	}

	function buildParticipants(f: Sheet): Participant[] {
		const membersOf = (l: Player[]) => l.map((j) => ({ id: j.id, nom: j.nom }));
		if (f.mode === 'cooperatif')
			return [
				{ id: newId(), nom: 'Le groupe', couleur: 'bleu', symbole: 'marcassin', joueurs: membersOf(selection) }
			];
		if (f.mode === 'equipes') {
			const teams: Participant[] = [];
			for (let n = 0; n < teamCount; n++) {
				const l = selection.filter((j, i) => teamOf(j, i) === n);
				teams.push({
					id: newId(),
					nom: l.map((j) => j.nom).join(' et ').slice(0, 40) || `Équipe ${n + 1}`,
					...pickAppearance(teams),
					joueurs: membersOf(l)
				});
			}
			/* The team of the first player opens the turn. */
			return selection[0] ? startWith(teams, teamOf(selection[0], 0)) : teams;
		}
		return selection.map(({ id, nom: name, couleur: color, symbole: symbol }) => ({
			id,
			nom: name,
			couleur: color,
			symbole: symbol,
			joueurs: [{ id, nom: name }]
		}));
	}

	async function begin() {
		sheet ??= (await loading?.catch(() => null)) ?? null;
		if (!sheet) return;
		/* A name written without touching « Ajouter » counts too. */
		if (name.trim() && !(await addPlayer())) {
			error = '';
			nameInput?.focus();
			return;
		}
		const { min, max } = sheet.joueurs;
		const n = selection.length;
		error =
			n < min
				? `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}. Ajoutez-en ${min - n}.`
				: n > max
					? `Cette feuille accepte ${max} joueurs au plus. Retirez-en ${n - max}.`
					: '';
		const participants = buildParticipants(sheet);
		if (!error && participants.some((p) => p.joueurs.length === 0))
			error = 'Une équipe est vide. Placez au moins un joueur dans chacune.';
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
	<div class="pile">
		<h1>Jeu introuvable</h1>
		<p>Cette feuille n'existe pas ou a été supprimée. Choisissez un autre jeu.</p>
		<div><a class="btn principal" href={resolve('/')}>Voir les jeux</a></div>
	</div>
{:else}
	<div class="pile ecran">
		<GameSign {sheet} />
		<!-- The place of the link is kept while the sheet is read: what follows does not jump. -->
		{#if sheet}<VideoLink game={sheet} />{:else}<div class="place-video" aria-hidden="true"></div>{/if}

		{#if app.account}
			<div class="champ dedans partage">
				<label for="partage">Enregistrer la partie dans</label>
				<select id="partage" bind:value={() => shareWith, (v) => (chosenShare = v)}>
					<option value="appareil">{shareName({ type: 'appareil' })}</option>
					<option value="compte">{shareName({ type: 'compte', id: '' })}</option>
					{#each app.groups as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
				</select>
			</div>
		{/if}

		<div class="pile table">
		<fieldset>
			<legend><h2>Qui joue ?</h2></legend>
			{#if lastPlayers.length}
				<button class="btn tablee" type="button" onclick={() => ((error = ''), (chosen = lastPlayers))}><Icon name="rejouer" /><span>Comme la dernière fois : {joinNames(lastPlayers.map(nameOf))}</span></button>
			{/if}
			{#if offered.length}
				<ul class="joueurs">
					{#each offered as j (j.id)}
						<li>
							<label class="bascule tuile" data-couleur={j.couleur}>
								<input
									type="checkbox"
									checked={chosen.includes(j.id)}
									onchange={() => togglePlayer(j.id)}
								/>
								<span>
									<Token {...j} large />
									<span class="nom">{j.nom}</span>
									{#if chosen.includes(j.id)}<b class="tour chiffres" aria-hidden="true">{chosen.indexOf(j.id) + 1}</b>{/if}
								</span>
							</label>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="discret">Écrivez le nom des joueurs ci-dessous. Ils seront proposés la prochaine fois.</p>
			{/if}
		</fieldset>
		{#if selection.length > 1 && sheet}
			<button class="btn premier" type="button" onclick={drawFirst}><Icon name="patte" />Qui commence ?</button>
		{/if}
		{#if duplicate}<p>{duplicate[0].nom} a deux cartes. <a href={resolve('/joueurs')}>Les réunir</a></p>{/if}

		<form class="ajout" onsubmit={async (e) => { e.preventDefault(); if (await addPlayer()) nameInput?.focus(); }}>
			<div class="champ">
				<label for="nom">Ajouter un joueur</label>
				<input
					id="nom"
					bind:this={nameInput}
					bind:value={name}
					maxlength="40"
					autocomplete="off"
					autocapitalize="words"
					enterkeyhint="done"
					aria-invalid={nameError ? 'true' : undefined}
					aria-describedby={nameError ? 'erreur-nom' : undefined}
				/>
			</div>
			<button class="btn" type="submit" disabled={!ready}><Icon name="plus" /> Ajouter</button>
			{#if nameError}<p id="erreur-nom" class="erreur" role="alert">{nameError}</p>{/if}
		</form>
		</div>

		{#if selection.length > 1 && sheet}
			<section class="pile serre" aria-labelledby="ordre">
				<h2 id="ordre">{sheet.mode === 'equipes' ? 'Équipes' : 'Ordre du tour'}</h2>
				{#if sheet.mode === 'equipes'}
					<div class="rang">
						<label for="nb">Nombre d'équipes</label>
						<select id="nb" class="btn" bind:value={teamCount}>
							{#each [2, 3, 4] as n (n)}<option value={n}>{n}</option>{/each}
						</select>
					</div>
				{/if}
				<ol class="ordre papier">
					{#each selection as j, i (j.id)}
						<li>
							<span class="place"><span class="chiffres discret">{i + 1}</span><Token {...j} /><span>{j.nom}</span></span>
							{#if sheet.mode === 'equipes'}
								<select
									class="btn"
									aria-label="Équipe de {j.nom}"
									value={teamOf(j, i)}
									onchange={(e) => (teams[j.id] = Number(e.currentTarget.value))}
								>
									{#each { length: teamCount }, n}<option value={n}>Équipe {n + 1}</option>{/each}
								</select>
							{:else if i > 0}
								<button class="btn" type="button" aria-label="Avancer {j.nom} d'une place" onclick={() => movePlayerUp(i)}>
									<Icon name="haut" />
								</button>
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<!-- Present as soon as the sheet is read: the button does not jump. -->
		{#if !sheet || sheet.remarques?.length || sheet.source}
			<details class="papier plie">
				<summary>À savoir sur ce décompte</summary>
				<div class="pile serre">
					{#each sheet?.remarques ?? [] as r (r)}<p>{r}</p>{/each}
					{#if sheet?.source}
						<p class="discret">
							Source :
							{#if sheet.source.url}<a href={sheet.source.url} rel="noreferrer">{sheet.source.titre}</a
								>{:else}{sheet.source.titre}{/if}.
							{sheet.source.remarque ?? ''}
						</p>
						{#if artwork?.credit}
							<p class="discret"><a href={artwork.credit.url} rel="noreferrer">{artwork.credit.texte}</a>.</p>
						{:else if artwork}
							<p class="discret">Le logo et l'illustration appartiennent à l'éditeur du jeu.</p>
						{/if}
					{/if}
				</div>
			</details>
		{/if}

		<div class="depart">
			<p class="erreur" bind:this={errorZone} tabindex="-1" role="alert">{error}</p>
			<button class="btn principal" type="button" onclick={begin}>
				{selection.length ? `Commencer à ${selection.length}` : 'Commencer'}
			</button>
		</div>
	</div>
{/if}

{#if RaceComponent}
	{const Race = $derived(RaceComponent)}
	<Race players={selection} bind:open={raceOpen} onKeep={keepWinner} />
{/if}

<style>
	/* A chosen player lights up in their colour, with their place in the turn. */
	.joueurs {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(6.25rem, 100%), 1fr));
		gap: 0.625rem;
	}
	.joueurs li {
		display: grid;
	}
	.tuile > span {
		position: relative;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.5rem;
		padding: 1rem 0.4rem 0.75rem;
		background: var(--papier);
		border-radius: var(--r2);
		transition: transform 140ms ease-out;
	}
	.tuile input:active + span {
		transform: scale(0.96);
	}
	.tuile input:checked + span {
		background: var(--joueur);
		color: #fff;
		--jeton-fond: transparent;
	}
	.nom {
		max-width: 100%;
		font-size: 0.95rem;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 11 4 4;
	}
	.tour {
		position: absolute;
		top: 0.4rem;
		right: 0.6rem;
		font-size: 1.05rem;
		font-weight: 800;
	}
	.place-video {
		height: var(--geste);
	}
	:global([data-sans-video]) .place-video {
		display: none;
	}
	.ajout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: end;
		max-width: 34rem;
	}
	.ajout .erreur {
		grid-column: 1 / -1;
	}
	.partage {
		max-width: 34rem;
	}
	/* Next to the title: visible without scrolling, even with eight players. */
	.table {
		position: relative;
	}
	.table legend {
		display: flex;
		align-items: center;
		min-height: calc(var(--geste) + var(--proche));
	}
	.premier {
		position: absolute;
		top: 0;
		right: 0;
	}
	@media (min-width: 48rem) {
		.premier {
			right: auto;
			left: 8rem;
		}
	}
	.tablee {
		width: 100%;
		max-width: 34rem;
		justify-content: flex-start;
		margin-bottom: 0.625rem;
		background: var(--papier);
		text-align: left;
	}
	@media (max-width: 20.5rem) {
		.premier {
			position: static;
		}
	}
	.ordre {
		max-width: 34rem;
		padding-block: 0.25rem;
	}
	.ordre li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.75rem;
		overflow-wrap: anywhere;
	}
	.ordre li + li {
		border-top: 1px solid var(--trait-doux);
	}
	.place {
		display: grid;
		grid-template-columns: 1rem auto minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
		font-weight: 600;
	}
	summary {
		min-height: 2.75rem;
		display: list-item;
		padding-block: 0.6rem;
		cursor: pointer;
		font-weight: 650;
	}
	/* The sticky button never covers the element that has focus. */
	:global(html:has(.depart)) {
		scroll-padding-bottom: calc(var(--barre) + 6.5rem);
	}
	.depart {
		position: sticky;
		bottom: calc(var(--barre) + env(safe-area-inset-bottom));
		margin-inline: calc(-1 * var(--gouttiere));
		padding: 1.5rem var(--gouttiere) 0.75rem;
		background: linear-gradient(transparent, var(--tapis) 1.5rem);
	}
	.depart .btn {
		width: 100%;
		max-width: 34rem;
		min-height: 3.75rem;
		border-radius: var(--r2);
		font-size: 1.2rem;
	}
	.depart .erreur:not(:empty) {
		padding-bottom: 0.5rem;
	}
	@media (min-width: 48rem) {
		.joueurs {
			grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		}
		.depart {
			bottom: 0;
			max-width: 34rem;
			margin-inline: 0;
			padding-inline: 0;
		}
	}
	@media (max-height: 26rem) {
		.depart {
			position: static;
		}
	}
</style>
