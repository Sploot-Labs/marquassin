<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { loadLook, lookOf } from '#lib/domains/games/services/looks.svelte.ts';
	import type { Field, Round, Value } from '#lib/domains/games/model/sheet.ts';
	import { themeOf } from '#lib/domains/games/services/catalog.ts';
	import { applyTheme } from '#lib/domains/games/services/theme.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { mergeMatch } from '#lib/domains/match/model/merge.ts';
	import {
		addAndOpenRound,
		enterPhoto,
		enterValue,
		finishMatch,
		moveTo,
		nextStep,
		openRound,
		putFirst,
		redo,
		reopenMatch,
		showChange,
		undo
	} from '#lib/domains/match/model/play.ts';
	import { computeScores, findOmissions, nothingEntered } from '#lib/domains/match/model/scoring.ts';
	import { Announcer } from '#lib/domains/match/services/announcer.svelte.ts';
	import { hasPhotoSheet, loadPhotoGames } from '#lib/domains/match/services/photo.ts';
	import { MatchSaver } from '#lib/domains/match/services/saver.svelte.ts';
	import { keepScreenOn } from '#lib/domains/match/services/wake-lock.ts';
	import { formatNumber, joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import RaceLauncher from '#lib/domains/draw/components/RaceLauncher.svelte';
	import ActionBar from '#lib/domains/match/components/ActionBar.svelte';
	import EndDialog from '#lib/domains/match/components/EndDialog.svelte';
	import Entry from '#lib/domains/match/components/Entry.svelte';
	import FinishedMatch from '#lib/domains/match/components/FinishedMatch.svelte';
	import Options from '#lib/domains/match/components/Options.svelte';
	import PhotoLauncher from '#lib/domains/match/components/PhotoLauncher.svelte';
	import PlayerRack from '#lib/domains/match/components/PlayerRack.svelte';
	import ScoreTable from '#lib/domains/match/components/ScoreTable.svelte';
	import Slate from '#lib/domains/match/components/Slate.svelte';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';

	let match = $state.raw<Match | null>(null);
	let status = $state<'charge' | 'prete' | 'absente'>('charge');
	const saver = new MatchSaver();
	const announcer = new Announcer();

	const results = $derived(match && computeScores(match));
	const position = $derived(match?.position);
	const active = $derived(
		match?.participants.find((p) => p.id === position?.participant && !p.retire) ??
			match?.participants.find((p) => !p.retire)
	);
	const activeResult = $derived(results?.participants.find((x) => x.participant.id === active?.id));
	const activeCell = $derived(position?.manche === 'F' ? activeResult?.final : activeResult?.rounds[position?.manche ?? 0]);
	const finished = $derived(match?.statut === 'terminee');
	const next = $derived(match && results ? nextStep(match, results.endReached) : null);
	const gameId = $derived(match?.feuille.id);

	const omissions = $derived(match && results && !finished ? findOmissions(match, results) : []);
	/** Only the round that just ended is recalled during entry. The others wait for the end. */
	const recentOmissions = $derived(
		omissions.filter((o) => o.round === (position?.manche === 'F' ? (match?.manches ?? 0) : (position?.manche ?? 0)) - 1)
	);

	let optionsOpen = $state(false);
	let endOpen = $state(false);
	let raceOpen = $state(false);
	let photoOpen = $state(false);
	let race = $state<RaceLauncher>();
	let photo = $state<PhotoLauncher>();

	const theme = $derived(match ? themeOf(match.feuille) : status === 'absente' ? 'table' : null);
	$effect(() => {
		if (!theme) return;
		localSetting('ambiance', theme);
		localSetting('jeu', gameId ?? '');
		return applyTheme(theme, gameId);
	});
	/* The home page keeps the place of this match from the first return. */
	$effect(() => {
		if (!match) return;
		const previous = localSetting('accueil') ?? '';
		const games = /jeux\d/.exec(previous)?.[0] ?? '';
		localSetting('accueil', `${finished ? 'rejouer' : previous.includes('rejouer') ? 'reprise rejouer' : 'reprise'} ${games}`.trim());
	});
	$effect(() => (app.keepAwake && match && !finished ? keepScreenOn() : undefined));

	const id = () => new URL(location.href).searchParams.get('id') ?? '';
	async function load() {
		const requested = id();
		const store = await app.store();
		let loaded = await store.get('partie', requested);
		/* The look comes with the match, but a slow network does not hold the points back. */
		if (loaded && !match) {
			await Promise.race([loadLook(loaded.feuille.id), new Promise((r) => setTimeout(r, 1500))]);
			/* The match may have changed or gone during the wait. */
			loaded = await store.get('partie', requested);
		}
		if (requested !== id()) return;
		/* Something may have been typed while reading: merge. */
		match = loaded && match?.id === loaded.id ? { ...mergeMatch(match, loaded), position: match.position } : loaded;
		status = loaded ? 'prete' : 'absente';
	}
	let seen = $state('');
	$effect(() => {
		const requestedId = page.url.searchParams.get('id') ?? '';
		if (requestedId === seen) return;
		seen = requestedId;
		match = null;
		optionsOpen = endOpen = false;
		status = 'charge';
		load().catch((e) => {
			console.error(e);
			status = 'absente';
		});
	});
	onMount(() =>
		onDocumentChange((type, who) => {
			if (type === 'partie' && who === id()) void load();
		})
	);

	function edit(change: (m: Match) => Match) {
		if (!match) return;
		const previous = match;
		match = change(match);
		if (match !== previous) saver.save(match);
	}
	async function focusOn(selector: string) {
		await tick();
		document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
		scrollTo({ top: 0 });
	}
	/** Told with the total it leads to, so once the entry is computed. */
	function announce(what: string) {
		announcer.soon(() => {
			const t = activeResult?.total;
			return `${what}. Total de ${active?.nom} : ${t == null ? 'vide' : formatNumber(t)}.`;
		});
	}

	function enter(field: Field, v: Value | null, mergeKey?: string) {
		if (!active || !position) return;
		const { id: who } = active;
		const { manche: round } = position;
		edit((m) => enterValue(m, round, who, field.id, v, mergeKey));
		const text = v === null ? 'vide' : Array.isArray(v) ? v.join(', ') || 'aucune' : v === true ? 'oui' : v === false ? 'non' : formatNumber(v);
		announce(`${field.libelle} : ${text}`);
	}
	function stepBack(step: typeof undo, verb: string) {
		const action = step === undo ? match?.journal.at(-1) : match?.refaire.at(-1);
		if (!action) return;
		edit((m) => showChange(step(m), action));
		announcer.now(`${verb} : ${action.libelle}.`);
	}
	function correct(participant: string, round: Round) {
		if (match?.participants.find((p) => p.id === participant)?.retire) {
			messages.say('Ce joueur est retiré. Remettez-le depuis les options pour corriger ses points.');
			return;
		}
		edit((m) => moveTo(openRound(finished ? reopenMatch(m) : m, round), { participant, manche: round, vue: 'saisie' }));
		void focusOn('#joueur-actif');
	}
	function advance() {
		if (!next) return;
		if (next.type === 'terminer') return finish();
		const step = next;
		edit((m) => (step.type === 'nouvelle-manche' ? addAndOpenRound(m, step.participant) : moveTo(m, { participant: step.participant, manche: step.round })));
		scrollTo({ top: 0 });
		const p = match?.participants.find((x) => x.id === step.participant);
		announcer.now(`${p?.nom}, ${roundName(match!.feuille, match!.position.manche).toLowerCase()}.`);
	}

	/** Games this account can read from a photo, with the version of their sheet. */
	let photoGames = $state.raw<Record<string, number>>({});
	const accountId = $derived(app.account?.id);
	$effect(() => {
		photoGames = {};
		if (!accountId || !gameId || !hasPhotoSheet(gameId)) return;
		let done = false;
		void loadPhotoGames().then((games) => !done && (photoGames = games));
		return () => (done = true);
	});
	const canPhotograph = $derived(!!match && position?.manche !== 'F' && photoGames[match.feuille.id] === match.feuille.version);
	function takePhoto() {
		if (active && typeof position?.manche === 'number') void photo?.start({ participant: active, round: position.manche });
	}
	function keepPhoto(target: { participant: { id: string; nom: string }; round: number }, values: Record<string, Value | null>) {
		/* Another device may have finished the match meanwhile. As for a correction, it is reopened: the reading is not lost. */
		if (finished) messages.say('La partie était terminée. Elle est rouverte avec les points de cette photo.');
		edit((m) => enterPhoto(finished ? reopenMatch(m) : m, target.round, target.participant.id, values));
		announce(`Photo de ${target.participant.nom} enregistrée`);
	}

	const untouched = $derived(!!match && !match.journal.length && !match.refaire.length);
	const runners = $derived(match?.participants.filter((p) => !p.retire) ?? []);
	function keepOrder(winner: number) {
		const first = runners[winner];
		if (!first) return;
		edit((m) => putFirst(m, first.id));
		void focusOn('#joueur-actif');
	}

	/** An omission would distort the result, and a match without points has none: ask first. */
	function finish(anyway = false) {
		if (!match) return;
		endOpen = !anyway && (nothingEntered(match) || omissions.length > 0);
		if (endOpen) return;
		edit((m) => finishMatch(m));
		void focusOn('#titre-partie');
	}
	async function discard() {
		if (!match) return;
		const { id: discardedId } = match;
		await saver.settled();
		await (await app.store()).delete('partie', discardedId);
		await goto(resolve('/'), { replaceState: true });
		messages.say("Partie abandonnée. Elle n'apparaît pas dans l'historique.");
	}

	function onKeydown(e: KeyboardEvent) {
		if (optionsOpen || photoOpen || raceOpen || endOpen || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		const t = e.key.toLowerCase();
		if (t === 'z' || t === 'y') {
			e.preventDefault();
			if (t === 'y' || e.shiftKey) stepBack(redo, 'Rétabli');
			else stepBack(undo, 'Annulé');
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />
<svelte:head>
	<title>{match ? `${finished ? 'Résultat de' : 'Partie de'} ${match.feuille.nom}` : 'Partie'}, Marquassin</title>
</svelte:head>

{#if status === 'absente'}
	<div class="stack empty">
		<h1>Partie introuvable</h1>
		<p>Elle a été supprimée, ou elle se trouve sur un autre appareil. Vous pouvez la chercher dans l'historique ou en commencer une autre.</p>
		<div class="line">
			<a class="btn primary" href={resolve('/')}>Commencer une partie</a>
			<a class="btn" href={resolve('/historique')}>Voir l'historique</a>
		</div>
	</div>
{:else if !match || !results || !position || !active || !next}
	<div class="stack empty"><h1>Partie</h1><p>Lecture de la partie…</p></div>
{:else}
	<div class="head">
		<a class="btn bare" href={resolve('/')} aria-label="Quitter la partie, elle reste enregistrée"><Icon name="retour" /></a>
		<h1 id="titre-partie" tabindex="-1">{match.feuille.nom}{#if finished}<span class="sr">, résultat</span>{/if}</h1>
		<button class="btn bare" type="button" onclick={() => (optionsOpen = true)}><Icon name="options" />Options</button>
	</div>

	{#if saver.failed}
		<p class="paper error warning" role="alert">
			La dernière saisie n'est pas enregistrée. Libérez de la place sur l'appareil, puis touchez une case pour réessayer. Ne fermez pas cette page.
		</p>
	{/if}

	{#if finished}
		<FinishedMatch {match} {results} onReopen={() => { edit((m) => reopenMatch(m)); void focusOn('#joueur-actif'); }} onCorrect={correct} />
	{:else}
		<div class="board" data-view={position.vue}>
			<Slate
				{match}
				participant={active}
				total={activeResult?.total ?? null}
				onRound={(m) => edit((x) => moveTo(openRound(x, m), { manche: m }))}
				onNewRound={() => edit((x) => addAndOpenRound(x))}
			/>

			<div class="entry stack">
				{#if match.participants.length > 1}
					<PlayerRack {results} activeId={active.id} onChoose={(participant) => edit((m) => moveTo(m, { participant }))} />
				{/if}
				{#if canPhotograph}
					<div><button class="btn photo" type="button" onclick={takePhoto}><Icon name="photo" />Compter avec une photo</button></div>
				{/if}
				{#if recentOmissions[0]}
					<div class="paper line between forgotten" role="status">
						<p>{roundName(match.feuille, recentOmissions[0].round)} : {joinNames(recentOmissions.map((o) => o.participant.nom))} {recentOmissions.length > 1 ? "n'ont" : "n'a"} pas de points.</p>
						<button class="btn" type="button" onclick={() => correct(recentOmissions[0]!.participant.id, recentOmissions[0]!.round)}>Compléter</button>
					</div>
				{/if}
				<Entry {match} participant={active} result={activeCell} onEnter={enter} onNext={advance} />
				{#if results.endReached}
					<div class="paper line between">
						<p>{match.feuille.seuilFin !== undefined && match.feuille.manches === null ? `Un total a atteint ${match.feuille.seuilFin} : la partie peut s'arrêter.` : 'Tout est rempli.'}</p>
						<button class="btn" type="button" onclick={() => finish()}>Voir le résultat</button>
					</div>
				{:else}
					<div class="line">
						<button class="btn bare" type="button" onclick={() => finish()}>Terminer la partie maintenant</button>
					</div>
				{/if}
			</div>

			<section class="grid" aria-labelledby="t-tableau">
				<h2 id="t-tableau" tabindex="-1">{lookOf(match.feuille.id).titre ?? 'Tableau des scores'}</h2>
				<ScoreTable {match} {results} onCorrect={correct} />
			</section>
		</div>

		<ActionBar
			{match}
			{next}
			canDraw={untouched && runners.length > 1}
			onDraw={() => void race?.start()}
			onUndo={() => stepBack(undo, 'Annulé')}
			onRedo={() => stepBack(redo, 'Rétabli')}
			onView={(vue) => { edit((m) => moveTo(m, { vue })); void focusOn(vue === 'tableau' ? '#t-tableau' : '#joueur-actif'); }}
			onNext={advance}
		/>
	{/if}

	<Dialog title="Options de la partie" bind:open={optionsOpen}>
		<Options {match} onEdit={edit} onClose={() => (optionsOpen = false)} />
	</Dialog>
	<EndDialog {match} {omissions} bind:open={endOpen} onFinish={() => finish(true)} onDiscard={discard} onComplete={(o) => correct(o.participant.id, o.round)} />
	<RaceLauncher bind:this={race} players={runners} bind:open={raceOpen} onKeep={keepOrder} />
	<!-- Out of the entry area: a reading goes on when another device finishes the match. -->
	<PhotoLauncher bind:this={photo} {match} bind:open={photoOpen} onSave={keepPhoto} />
{/if}

<p class="sr" aria-live="polite" data-announcement>{announcer.text}</p>

<style>
	.empty {
		padding: 1.5rem 1rem;
	}
	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.25rem;
		padding: calc(0.25rem + env(safe-area-inset-top)) calc(var(--gutter) - 0.75rem) 0.25rem;
	}
	.photo {
		width: 100%;
	}
	.head .btn {
		color: inherit;
	}
	/* On a phone, the header and the slate are one, edge to edge. */
	@media (max-width: 63.99rem) {
		.head {
			background: var(--slate);
			color: var(--chalk);
		}
		.head :focus-visible {
			outline-color: var(--slate-focus);
			outline-offset: -2px;
		}
		[data-view='tableau'] {
			padding-top: 0.75rem;
		}
	}
	/* The hollow letters of the western font blur when small. */
	:global([data-mood='rails']) h1 {
		font-family: var(--title);
	}
	h1 {
		font-family: var(--letters);
		font-synthesis: none;
		font-size: 1.25rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.warning {
		margin: 0.5rem;
	}

	.board {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 0.75rem;
		padding: 0 var(--gutter) calc(var(--bar) + 1.5rem + env(safe-area-inset-bottom));
	}
	.grid h2 {
		font-family: var(--letters);
		font-synthesis: none;
		font-weight: 400;
		font-size: 1.75rem;
		line-height: 1.1;
		padding: 0.25rem 0 0.75rem;
		text-wrap: balance;
	}
	/* The text of the button lines up with that of the plates. */
	.entry .btn.bare {
		padding-inline: calc(0.75rem - 2px);
	}
	.between {
		justify-content: space-between;
	}
	.forgotten {
		flex-wrap: nowrap;
		padding: 0.5rem 0.5rem 0.5rem 1rem;
		line-height: 1.3;
	}

	@media (max-width: 63.99rem) {
		[data-view='saisie'] .grid,
		[data-view='tableau'] .entry,
		[data-view='tableau'] > :global(.slate) {
			display: none;
		}
	}
	@media (min-width: 64rem) {
		.board {
			grid-template-columns: minmax(22rem, 30rem) minmax(0, 1fr);
			grid-template-rows: auto 1fr;
			column-gap: 1.5rem;
			max-width: 90rem;
			margin-inline: auto;
		}
		.head {
			max-width: 90rem;
			margin-inline: auto;
			padding-inline: calc(var(--gutter) - 0.75rem);
		}
		.grid {
			grid-area: 1 / 2 / span 2;
			position: sticky;
			top: 0.5rem;
			align-self: start;
		}
	}
	/* Low landscape, or very large text: nothing stays stuck. */
	@media (max-height: 26rem), (max-width: 18rem) {
		.board {
			padding-bottom: 1rem;
		}
	}
	@media (max-height: 26rem) and (min-width: 30rem) {
		.head {
			padding-block: 0;
		}
		.entry {
			gap: 0.5rem;
		}
	}
</style>
