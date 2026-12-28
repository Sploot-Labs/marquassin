<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { lookOf } from '#lib/domains/games/model/look.ts';
	import type { Field, Round, Value } from '#lib/domains/games/model/sheet.ts';
	import { themeOf } from '#lib/domains/games/services/catalog.ts';
	import { applyTheme } from '#lib/domains/games/services/theme.ts';
	import type { Match, Participant, Position } from '#lib/domains/match/model/match.ts';
	import { mergeMatch } from '#lib/domains/match/model/merge.ts';
	import {
		addRound,
		canAddRound,
		enterPhoto,
		enterValue,
		finishMatch,
		nextStep,
		putFirst,
		redo,
		reopenMatch,
		stepsOf,
		undo
	} from '#lib/domains/match/model/play.ts';
	import { computeScores, findOmissions, nothingEntered, type Omission } from '#lib/domains/match/model/scoring.ts';
	import { matchSummary } from '#lib/domains/match/model/text.ts';
	import { isReceived } from '#lib/domains/match/services/list.ts';
	import { hasPhotoSheet } from '#lib/domains/match/services/photo.ts';
	import { replay } from '#lib/domains/match/services/start.ts';
	import { callApi } from '#lib/shared/api.ts';
	import { copyText } from '#lib/shared/device.ts';
	import { formatNumber, joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import { saveDraft } from '#lib/shared/storage/rescue.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Token from '#lib/domains/players/components/Token.svelte';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import Entry from '#lib/domains/match/components/Entry.svelte';
	import ScoreTable from '#lib/domains/match/components/ScoreTable.svelte';
	import Result from '#lib/domains/match/components/Result.svelte';
	import Options from '#lib/domains/match/components/Options.svelte';

	let match = $state.raw<Match | null>(null);
	let status = $state<'charge' | 'prete' | 'absente'>('charge');
	let options = $state(false);
	let announcement = $state('');
	let failed = $state(false);

	const r = $derived(match && computeScores(match));
	const pos = $derived(match?.position);
	const active = $derived(
		match?.participants.find((p) => p.id === pos?.participant && !p.retire) ??
			match?.participants.find((p) => !p.retire)
	);
	const ra = $derived(r?.participants.find((x) => x.participant.id === active?.id));
	const activeCell = $derived(pos?.manche === 'F' ? ra?.final : ra?.rounds[pos?.manche ?? 0]);
	const finished = $derived(match?.statut === 'terminee');
	const next = $derived(match && r ? nextStep(match, r.endReached) : null);
	const neighbour = $derived(
		next && 'participant' in next ? match?.participants.find((p) => p.id === next.participant) : null
	);

	const omissions = $derived(match && r && !finished ? findOmissions(match, r) : []);
	/** Only the round that just ended is recalled during entry. The others wait for the end. */
	const recentOmissions = $derived(
		omissions.filter((o) => o.round === (pos?.manche === 'F' ? (match?.manches ?? 0) : (pos?.manche ?? 0)) - 1)
	);
	const omissionName = (o: Omission) => `${o.participant.nom}, ${roundName(match!.feuille, o.round).toLowerCase()}`;
	let endOpen = $state(false);
	/** A friend's match: only they can give it up. */
	const received = $derived(match ? isReceived(match) : false);

	const look = $derived(lookOf(match?.feuille.id ?? ''));
	/** Keeps the tab of the current round visible, without moving the page. */
	const center = (here: boolean) => (b: HTMLElement) => {
		const l = b.parentElement;
		if (here && l) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
	};

	const gameId = $derived(match?.feuille.id);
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

	const id = () => new URL(location.href).searchParams.get('id') ?? '';

	async function load() {
		const store = await app.store();
		const loaded = await store.get('partie', id());
		/* Something may have been typed while reading: merge. */
		match = loaded && match?.id === loaded.id ? { ...mergeMatch(match, loaded), position: match.position } : loaded;
		status = loaded ? 'prete' : 'absente';
	}

	/* Saves follow each other, in order, without blocking the screen. */
	let writes: Promise<unknown> = Promise.resolve();
	function keep(p: Match) {
		const dropDraft = saveDraft(p);
		writes = writes
			.then(async () => {
				await (await app.store()).save('partie', p);
				dropDraft();
				failed = false;
			})
			.catch((e) => {
				console.error(e);
				failed = true;
			});
	}
	function editMatch(f: (p: Match) => Match) {
		if (!match) return;
		const previous = match;
		match = f(match);
		if (match !== previous) keep(match);
	}
	function moveTo(p: Partial<Position>) {
		editMatch((x) => ({ ...x, position: { ...x.position, ...p } }));
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	/** A single message after a burst of keys. */
	function announce(inputId: string) {
		clearTimeout(timer);
		timer = setTimeout(() => {
			const t = ra?.total;
			announcement = `${inputId}. Total de ${active?.nom} : ${t == null ? 'vide' : formatNumber(t)}.`;
		}, 900);
	}
	function enterFieldValue(c: Field, v: Value | null, merged?: string) {
		if (!match || !active || !pos) return;
		const { id: who } = active;
		const { manche: round } = pos;
		editMatch((x) => enterValue(x, round, who, c.id, v, merged));
		const text = v === null ? 'vide' : Array.isArray(v) ? v.join(', ') || 'aucune' : v === true ? 'oui' : v === false ? 'non' : formatNumber(v);
		announce(`${c.libelle} : ${text}`);
	}
	function stepBack(f: typeof undo, verb: string) {
		const action = f === undo ? match?.journal.at(-1) : match?.refaire.at(-1);
		if (!action) return;
		editMatch((x) => f(x));
		clearTimeout(timer);
		announcement = `${verb} : ${action.libelle}.`;
		/* Shows the cell concerned, otherwise undoing would go unnoticed. */
		const c = action.changements.find((x) => x.c.startsWith('s:'))?.c.slice(2).split('|');
		if (c && match) {
			const round: Round = c[0] === 'F' ? 'F' : Number(c[0]);
			if (round === 'F' || round < match.manches) moveTo({ participant: c[1]!, manche: round });
		}
		if (match && typeof match.position.manche === 'number' && match.position.manche >= match.manches)
			moveTo({ manche: match.manches - 1 });
	}
	/** Games this account can read from a photo, with the version of their sheet. */
	let photos = $state.raw<Record<string, number>>({});
	const accountId = $derived(app.account?.id);
	$effect(() => {
		photos = {};
		if (!accountId || !gameId || !hasPhotoSheet(gameId)) return;
		let done = false;
		/* Without a network or an answer, the button does not appear: entering by hand is enough. */
		callApi<{ photos?: Record<string, number> | null }>('GET', '/moi').then(
			(d) => !done && (photos = d.photos ?? {}),
			() => {}
		);
		return () => (done = true);
	});
	const canPhotograph = $derived(!!match && pos?.manche !== 'F' && photos[match.feuille.id] === match.feuille.version);
	let photo = $state.raw<{ Component: typeof import('#lib/domains/match/components/PhotoReader.svelte').default; who: Participant; round: number } | null>(null);
	let photoOpen = $state(false);
	async function takePhoto() {
		if (!active || typeof pos?.manche !== 'number') return;
		const target = { who: active, round: pos.manche };
		try {
			photo = { Component: (await import('#lib/domains/match/components/PhotoReader.svelte')).default, ...target };
			photoOpen = true;
		} catch {
			messages.say('Pas de réseau. Réessayez une fois connecté, ou saisissez les points à la main.');
		}
	}
	function keepPhoto(values: Record<string, Value | null>) {
		if (!photo || !match) return;
		const { who, round } = photo;
		/* Another device may have finished the match meanwhile. As for a correction, it is reopened: the reading is not lost. */
		if (match.statut === 'terminee') {
			editMatch((x) => reopenMatch(x));
			messages.say('La partie était terminée. Elle est rouverte avec les points de cette photo.');
		}
		editMatch((x) => enterPhoto(x, round, who.id, values));
		announce(`Photo de ${who.nom} enregistrée`);
	}
	/** While nothing is done, there is nothing to undo: the bar offers to draw the first player. */
	const untouched = $derived(!!match && !match.journal.length && !match.refaire.length);
	const runners = $derived(match?.participants.filter((p) => !p.retire) ?? []);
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
	function keepOrder(winner: number) {
		const first = runners[winner];
		if (!first) return;
		editMatch((x) => putFirst(x, first.id));
		void focusOn('#joueur-actif');
	}
	async function focusOn(selector: string) {
		await tick();
		document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
		scrollTo({ top: 0 });
	}
	/** An omission would distort the result, and a match without points has none: ask first. */
	function finish(anyway = false) {
		if (!match) return;
		endOpen = !anyway && (nothingEntered(match) || omissions.length > 0);
		if (endOpen) return;
		editMatch((x) => finishMatch(x));
		void focusOn('#titre-partie');
	}
	async function discard() {
		if (!match) return;
		const { id: discardedId } = match;
		await writes;
		await (await app.store()).delete('partie', discardedId);
		await goto(resolve('/'), { replaceState: true });
		messages.say("Partie abandonnée. Elle n'apparaît pas dans l'historique.");
	}
	function advance() {
		if (!next) return;
		if (next.type === 'terminer') return finish();
		if (next.type === 'nouvelle-manche')
			editMatch((x) => {
				const y = addRound(x);
				return { ...y, position: { ...y.position, participant: next.participant, manche: y.manches - 1 } };
			});
		else moveTo({ participant: next.participant, manche: next.round });
		scrollTo({ top: 0 });
		const p = match?.participants.find((x) => x.id === next.participant);
		announcement = `${p?.nom}, ${roundName(match!.feuille, match!.position.manche).toLowerCase()}.`;
	}
	function correct(participant: string, round: Round) {
		if (match?.participants.find((p) => p.id === participant)?.retire) {
			messages.say('Ce joueur est retiré. Remettez-le depuis les options pour corriger ses points.');
			return;
		}
		if (finished) editMatch((x) => reopenMatch(x));
		editMatch((x) => openRound(x, round));
		moveTo({ participant, manche: round, vue: 'saisie' });
		void focusOn('#joueur-actif');
	}
	/** Known number of rounds: all have their tab, even those to come. */
	const all = (p: Match): Round[] => [
		...Array.from({ length: Math.max(p.manches, p.feuille.manches ?? 0) }, (_, i) => i),
		...(stepsOf(p).includes('F') ? (['F'] as const) : [])
	];
	const openRound = (x: Match, m: Round) => {
		while (m !== 'F' && m >= x.manches && canAddRound(x)) x = addRound(x);
		return x;
	};
	function chooseRound(m: Round) {
		editMatch((x) => {
			const y = openRound(x, m);
			return { ...y, position: { ...y.position, manche: m } };
		});
	}
	function newRound() {
		editMatch((x) => {
			const y = addRound(x);
			return { ...y, position: { ...y.position, manche: y.manches - 1 } };
		});
	}

	/* The screen stays on while the page is visible and the option is active. */
	$effect(() => {
		if (!app.keepAwake || !match || finished || !('wakeLock' in navigator)) return;
		let lock: WakeLockSentinel | null = null;
		let done = false;
		const requestLock = async () => {
			if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
			try {
				const v = await navigator.wakeLock.request('screen');
				if (done) void v.release();
				else lock = v;
			} catch {
				/* Low battery or refusal: the match goes on normally. */
			}
		};
		void requestLock();
		document.addEventListener('visibilitychange', requestLock);
		return () => {
			done = true;
			document.removeEventListener('visibilitychange', requestLock);
			void lock?.release();
		};
	});

	let seen = $state('');
	$effect(() => {
		const requestedId = page.url.searchParams.get('id') ?? '';
		if (requestedId === seen) return;
		seen = requestedId;
		match = null;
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

	function onKeydown(e: KeyboardEvent) {
		if (options || photoOpen || raceOpen || endOpen || !(e.ctrlKey || e.metaKey) || e.altKey) return;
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
	<div class="pile vide">
		<h1>Partie introuvable</h1>
		<p>Elle a été supprimée, ou elle se trouve sur un autre appareil. Vous pouvez la chercher dans l'historique ou en commencer une autre.</p>
		<div class="rang">
			<a class="btn principal" href={resolve('/')}>Commencer une partie</a>
			<a class="btn" href={resolve('/historique')}>Voir l'historique</a>
		</div>
	</div>
{:else if !match || !r || !pos || !active}
	<div class="pile vide"><h1>Partie</h1><p>Lecture de la partie…</p></div>
{:else}
	{const p = $derived(match)}
	<div class="tete">
		<a class="btn nu" href={resolve('/')} aria-label="Quitter la partie, elle reste enregistrée"><Icon name="retour" /></a>
		<h1 id="titre-partie" tabindex="-1">{p.feuille.nom}{#if finished}<span class="sr">, résultat</span>{/if}</h1>
		<button class="btn nu" type="button" onclick={() => (options = true)}><Icon name="options" />Options</button>
	</div>

	{#if failed}
		<p class="papier erreur alerte" role="alert">
			La dernière saisie n'est pas enregistrée. Libérez de la place sur l'appareil, puis touchez une case pour réessayer. Ne fermez pas cette page.
		</p>
	{/if}

	{#if finished}
		<div class="fin pile ecran">
			<Result match={p} results={r} />
			<div class="rang actions">
				<button class="btn principal" type="button" onclick={() => replay(p)}>Rejouer avec les mêmes joueurs</button>
				<button class="btn" type="button" onclick={() => copyText(matchSummary(p))}>Copier le résumé</button>
				<a class="btn" href={resolve(`/imprimer?partie=${p.id}`)}>Imprimer</a>
				<button class="btn" type="button" onclick={() => { editMatch((x) => reopenMatch(x)); void focusOn('#joueur-actif'); }}>Reprendre la partie</button>
			</div>
			<ScoreTable match={p} results={r} onCorrect={correct} />
			{#if p.note}<section class="papier"><h2>Note</h2><p class="note">{p.note}</p></section>{/if}
			<div><a class="btn nu" href={resolve('/')}>Changer de jeu</a></div>
		</div>
	{:else}
		<div class="plateau" data-vue={pos.vue}>
			<div class="ardoise">
				<h2 id="joueur-actif" tabindex="-1"><Token {...active} large /><span class="qui">{active.nom}</span></h2>
				<p class="total">
					<span>Total</span>
					<strong class={['chiffres', { rien: ra?.total == null }]} data-total>{ra?.total == null ? 'vide' : formatNumber(ra.total)}</strong>
				</p>
				{#if p.feuille.manches !== 1}
					{const list = $derived(all(p))}
					<div class="manches" role="group" aria-label="Manche">
						{#each list as m (m)}
							{const here = $derived(m === pos.manche)}
							{const name = $derived(roundName(p.feuille, m))}
							{const rule = $derived(m === 'F' ? undefined : look.regles?.[m])}
							<button type="button" aria-current={here ? 'true' : undefined} onclick={() => chooseRound(m)} {@attach center(here)}>
								{#if list.length <= 4 || here || m === 'F'}<span>{name}</span>{:else}<span class="sr">{name}</span><span aria-hidden="true">{m + 1}</span>{/if}
								{#if rule && (list.length <= 4 || here)}<small>{rule}</small>{/if}
							</button>
						{/each}
						{#if p.feuille.manches === null && canAddRound(p)}
							<button type="button" aria-label="Ajouter : {roundName(p.feuille, p.manches).toLowerCase()}" onclick={newRound}><Icon name="plus" /></button>
						{/if}
					</div>
				{/if}
			</div>

			<div class="saisie pile">
				{#if p.participants.length > 1}
					<ul class="ratelier" aria-label="Choisir un joueur">
						{#each r.participants.filter((x) => !x.participant.retire) as x (x.participant.id)}
							{const here = $derived(x.participant.id === active.id)}
							<li>
								<button type="button" data-couleur={x.participant.couleur} aria-current={here ? 'true' : undefined} onclick={() => moveTo({ participant: x.participant.id })}>
									<Token {...x.participant} />
									<span class="chiffres">{#if x.total === null}<span class="sr">vide</span>{:else}{formatNumber(x.total)}{/if}</span>
									<span class="petit-nom">{x.participant.nom}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
				{#if canPhotograph}
					<div><button class="btn photo" type="button" onclick={takePhoto}><Icon name="photo" />Compter avec une photo</button></div>
				{/if}
				{#if recentOmissions[0]}
					<div class="papier rang entre oubli" role="status">
						<p>{roundName(p.feuille, recentOmissions[0].round)} : {joinNames(recentOmissions.map((o) => o.participant.nom))} {recentOmissions.length > 1 ? "n'ont" : "n'a"} pas de points.</p>
						<button class="btn" type="button" onclick={() => correct(recentOmissions[0]!.participant.id, recentOmissions[0]!.round)}>Compléter</button>
					</div>
				{/if}
				<Entry match={p} participant={active} result={activeCell} onEnter={enterFieldValue} onNext={advance} />
				{#if r.endReached}
					<div class="papier rang entre">
						<p>{p.feuille.seuilFin !== undefined && p.feuille.manches === null ? `Un total a atteint ${p.feuille.seuilFin} : la partie peut s'arrêter.` : 'Tout est rempli.'}</p>
						<button class="btn" type="button" onclick={() => finish()}>Voir le résultat</button>
					</div>
				{:else}
					<div class="rang">
						<button class="btn nu" type="button" onclick={() => finish()}>Terminer la partie maintenant</button>
					</div>
				{/if}
			</div>

			<section class="grille" aria-labelledby="t-tableau">
				<h2 id="t-tableau" tabindex="-1">{look.titre ?? 'Tableau des scores'}</h2>
				<ScoreTable match={p} results={r} onCorrect={correct} />
			</section>
		</div>

		<div class="barre" role="group" aria-label="Actions de la partie">
			{#if untouched && runners.length > 1}
				<button class="premier" type="button" onclick={drawFirst}><Icon name="patte" />Qui commence ?</button>
			{:else}
				<button type="button" aria-disabled={!p.journal.length} onclick={() => stepBack(undo, 'Annulé')}><Icon name="annuler" />Annuler</button>
				<button type="button" aria-disabled={!p.refaire.length} onclick={() => stepBack(redo, 'Rétabli')}><Icon name="retablir" />Rétablir</button>
			{/if}
			{#if pos.vue === 'saisie'}
				<button class="vue" type="button" onclick={() => { moveTo({ vue: 'tableau' }); void focusOn('#t-tableau'); }}><Icon name="tableau" />Tableau</button>
			{:else}
				<button class="vue" type="button" onclick={() => { moveTo({ vue: 'saisie' }); void focusOn('#joueur-actif'); }}><Icon name="crayon" />Saisie</button>
			{/if}
			<button class="suivant" type="button" onclick={advance}>
				{#if next?.type === 'terminer'}Voir le résultat
				{:else if next?.type === 'nouvelle-manche'}{roundName(p.feuille, p.manches)}
				{:else if next && next.round !== pos.manche}{roundName(p.feuille, next.round)}
				{:else}<span class="sr">Joueur suivant : </span><span class="qui">{neighbour?.nom}</span>{/if}
				<span class="fleche"><Icon name="retour" /></span>
			</button>
		</div>
	{/if}

	<Dialog title="Options de la partie" bind:open={options}>
		<Options match={p} onEdit={editMatch} onClose={() => (options = false)} />
	</Dialog>
	<Dialog title={nothingEntered(p) ? 'Aucun point saisi' : 'Il manque des points'} bind:open={endOpen}>
		{#if nothingEntered(p)}
			<p>Cette partie n'a pas de score. Continuez-la, {received ? 'ou revenez-y plus tard.' : 'ou abandonnez-la : elle ne sera pas gardée.'}</p>
			<button class="btn principal" type="button" onclick={() => (endOpen = false)}>Continuer la partie</button>
			{#if !received}<button class="btn danger" type="button" onclick={discard}>Abandonner la partie</button>{/if}
		{:else}
			<p>Une manche vide n'ajoute rien au total, ce qui peut changer le gagnant. Touchez-la pour la compléter.</p>
			<ul class="pile serre">
				{#each omissions as o (`${o.participant.id}|${o.round}`)}
					<li><button class="btn manque" type="button" onclick={() => { endOpen = false; correct(o.participant.id, o.round); }}><Token {...o.participant} />{omissionName(o)}</button></li>
				{/each}
			</ul>
			<button class="btn principal" type="button" onclick={() => finish(true)}>Voir le résultat quand même</button>
		{/if}
	</Dialog>
	{#if RaceComponent}
		{const Race = $derived(RaceComponent)}
		<Race players={runners} bind:open={raceOpen} onKeep={keepOrder} />
	{/if}
	{#if photo}
		<photo.Component match={p} participant={photo.who} round={photo.round} bind:open={photoOpen} onSave={keepPhoto} />
	{/if}
{/if}

<p class="sr" aria-live="polite" data-annonce>{announcement}</p>

<style>
	.vide {
		padding: 1.5rem 1rem;
	}
	.tete {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.25rem;
		padding: calc(0.25rem + env(safe-area-inset-top)) calc(var(--gouttiere) - 0.75rem) 0.25rem;
	}
	.photo {
		width: 100%;
	}
	.tete .btn {
		color: inherit;
	}
	/* On a phone, the header and the slate are one, edge to edge. */
	@media (max-width: 63.99rem) {
		.tete {
			background: var(--ardoise);
			color: var(--craie);
		}
		.tete :focus-visible {
			outline-color: var(--focus-ardoise);
			outline-offset: -2px;
		}
		.plateau .ardoise {
			margin-inline: calc(-1 * var(--gouttiere));
			padding-inline: var(--gouttiere);
			border-radius: 0 0 var(--r3) var(--r3);
		}
		.plateau .ardoise::before {
			mask: linear-gradient(transparent, #000 3rem);
		}
		[data-vue='tableau'] {
			padding-top: 0.75rem;
		}
	}
	/* The hollow letters of the western font blur when small. */
	:global([data-ambiance='rails']) h1 {
		font-family: var(--titre);
	}
	h1 {
		font-family: var(--lettres);
		font-synthesis: none;
		font-size: 1.25rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alerte {
		margin: 0.5rem;
	}
	.fin {
		padding: 0 var(--gouttiere) 2rem;
		max-width: 64rem;
		margin-inline: auto;
	}
	.actions .principal {
		flex: 1 1 100%;
		min-height: 3.5rem;
	}
	.actions .btn {
		flex-grow: 1;
	}
	.note {
		white-space: pre-wrap;
	}

	.plateau {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 0.75rem;
		padding: 0 var(--gouttiere) calc(var(--barre) + 1.5rem + env(safe-area-inset-bottom));
	}
	.ardoise {
		position: sticky;
		top: 0;
		z-index: 5;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem 0.75rem;
		align-items: center;
		padding: 0.5rem 1rem 1rem;
	}
	.ardoise h2 {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		font-size: 1.45rem;
	}
	.qui {
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.total {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		color: var(--craie-2);
	}
	.total strong {
		font-size: 3rem;
		letter-spacing: -0.03em;
		line-height: 1;
		font-weight: 800;
		color: var(--craie);
	}
	.total .rien {
		font-size: 1.35rem;
		letter-spacing: 0;
		line-height: 3rem;
		font-weight: 500;
	}
	/* The rounds as tabs, with what they change. */
	.manches {
		grid-column: 1 / -1;
		position: relative;
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		scrollbar-width: none;
		margin: -4px;
		padding: 4px;
	}
	.manches button {
		flex: 1 0 auto;
		min-width: 3rem;
		min-height: 2.75rem;
		display: grid;
		place-content: center;
		justify-items: center;
		padding: 0.25rem 0.75rem;
		border: 1.5px solid color-mix(in srgb, var(--craie) 45%, transparent);
		border-radius: var(--r1);
		background: var(--ardoise);
		color: var(--craie);
		font-weight: 700;
		line-height: 1.15;
	}
	.manches small {
		font-size: 0.8125rem;
		font-weight: 450;
	}
	.manches [aria-current] {
		border-color: var(--vif);
		background: var(--vif);
		color: var(--ardoise);
	}
	.grille h2 {
		font-family: var(--lettres);
		font-synthesis: none;
		font-weight: 400;
		font-size: 1.75rem;
		line-height: 1.1;
		padding: 0.25rem 0 0.75rem;
		text-wrap: balance;
	}
	.ratelier {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(4.75rem, 1fr));
		gap: 0.375rem;
	}
	.ratelier button {
		width: 100%;
		height: 100%;
		min-height: 3.25rem;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0 0.3rem;
		padding: 0.4rem 0.5rem;
		border: 1px solid transparent;
		border-radius: var(--r1);
		background: var(--papier);
		font-weight: 750;
		text-align: right;
	}
	/* « −102 » fits on one line, with four players on a small phone. */
	.ratelier .chiffres {
		white-space: nowrap;
	}
	.ratelier :global(.jeton) {
		font-size: 0.8125rem;
	}
	.ratelier button[aria-current] {
		background: var(--joueur);
		color: #fff;
		--jeton-fond: transparent;
	}
	/* The text of the button lines up with that of the plates. */
	.saisie .btn.nu {
		padding-inline: calc(0.75rem - 2px);
	}
	.petit-nom {
		grid-column: 1 / -1;
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
	}
	.entre {
		justify-content: space-between;
	}
	.oubli {
		flex-wrap: nowrap;
		padding: 0.5rem 0.5rem 0.5rem 1rem;
		line-height: 1.3;
	}
	.manque {
		width: 100%;
		justify-content: flex-start;
		text-align: left;
	}

	.barre {
		position: fixed;
		inset: auto 0 0;
		z-index: 10;
		display: grid;
		grid-template-columns: repeat(3, minmax(3.5rem, auto)) minmax(0, 1fr);
		gap: 0.25rem;
		padding: 0.375rem 0.375rem calc(0.375rem + env(safe-area-inset-bottom));
		background: var(--papier);
		box-shadow: 0 -1px 0 var(--trait-doux);
	}
	.barre button {
		min-height: 3.5rem;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.1rem;
		padding: 0.25rem;
		border: 0;
		border-radius: var(--r2);
		background: none;
		font-size: 0.8125rem;
	}
	/* In place of « Annuler » and « Rétablir ». */
	.barre .premier {
		grid-column: span 2;
		font-weight: 700;
	}
	.barre button[aria-disabled='true'] {
		color: var(--encre-2);
		cursor: default;
	}
	.barre button:focus-visible {
		outline-offset: -3px;
	}
	.barre .suivant {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		min-width: 0;
		background: var(--bois);
		color: var(--sur-bois);
		font-size: 1.0625rem;
		font-weight: 750;
		line-height: 1.15;
	}
	.fleche {
		rotate: 180deg;
	}

	@media (max-width: 63.99rem) {
		[data-vue='saisie'] .grille,
		[data-vue='tableau'] .saisie,
		[data-vue='tableau'] .ardoise {
			display: none;
		}
	}
	@media (min-width: 64rem) {
		.plateau {
			grid-template-columns: minmax(22rem, 30rem) minmax(0, 1fr);
			grid-template-rows: auto 1fr;
			column-gap: 1.5rem;
			max-width: 90rem;
			margin-inline: auto;
		}
		.tete {
			max-width: 90rem;
			margin-inline: auto;
			padding-inline: calc(var(--gouttiere) - 0.75rem);
		}
		.grille {
			grid-area: 1 / 2 / span 2;
			position: sticky;
			top: 0.5rem;
			align-self: start;
		}
		.barre .vue {
			display: none;
		}
		.barre {
			padding-inline: max(1.5rem, calc((100vw - 90rem) / 2 + 1.5rem));
			grid-template-columns: repeat(2, 5rem) minmax(0, 18rem);
		}
	}
	/* Low landscape, or very large text: nothing stays stuck. */
	@media (max-height: 26rem), (max-width: 18rem) {
		.ardoise {
			position: static;
		}
		.barre {
			position: sticky;
			bottom: 0;
		}
		.plateau {
			padding-bottom: 1rem;
		}
	}
	@media (max-height: 26rem) and (min-width: 30rem) {
		.ardoise {
			position: sticky;
			padding-block: 0.1rem;
			grid-template-columns: minmax(0, 1fr) auto auto;
		}
		.manches {
			grid-column: auto;
			max-width: 45vw;
		}
		.total strong {
			font-size: 1.6rem;
		}
		.tete {
			padding-block: 0;
		}
		/* A row of low plates: the keypad moves back above the bar. */
		.ratelier button {
			min-height: 2.75rem;
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding-block: 0.1rem;
		}
		.petit-nom {
			grid-column: 2;
			grid-row: 1;
		}
		.ratelier .chiffres {
			grid-column: 3;
		}
		.saisie {
			gap: 0.5rem;
		}
	}
	@media (max-width: 18rem) {
		.barre {
			position: static;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.barre .suivant {
			grid-column: 1 / -1;
		}
	}
</style>
