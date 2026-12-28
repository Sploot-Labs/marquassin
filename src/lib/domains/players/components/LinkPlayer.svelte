<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { copyText } from '#lib/shared/device.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { joinNames, sameName } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import { newPlayer } from '../model/appearance.ts';
	import type { Links } from '../model/links.ts';
	import type { Player } from '../model/player.ts';
	import { visibleCards } from '../services/duplicates.ts';
	import { addToAccount, mergePlayers, saveLinks } from '../services/links.ts';

	/** On the page of a player, a single question: who is it? */
	let {
		player,
		players,
		matches,
		inviting,
		goTo,
		onInvited,
		onDone,
		children
	}: {
		player: Player;
		players: Player[];
		matches: Match[];
		/** True on the invitation screen. */
		inviting: boolean;
		goTo: (view: 'fiche' | 'inviter') => void;
		/** The invitation was sent. */
		onInvited: () => void;
		onDone: () => void;
		/** What is added under « Plus ». */
		children: Snippet;
	} = $props();

	const id = $props.id();
	const NEW = '+';
	let other = $state('');
	let unlinking = $state(false);
	let identifier = $state('');
	let link = $state('');
	let qrPath = $state('');
	let side = $state(0);
	let showChannels = $state(false);
	let sent = $state(false);
	let error = $state('');
	let busy = $state(false);
	let asking = $state(false);

	const links = $derived(app.links);
	const linkInfo = $derived(links?.fiches[player.id]);
	const friend = $derived(linkInfo?.compte ? links?.proches.find((p) => p.id === linkInfo.compte) : undefined);
	const others = $derived(visibleCards(players).filter((j) => j.id !== player.id));
	/** The cards merged into this one. */
	const merged = $derived(players.filter((j) => links?.alias[j.id] === player.id));
	const isMe = $derived(links?.moi === player.id);
	/** Two different accounts are two people. */
	const mergeable = $derived(others.filter((j) => !(linkInfo?.compte && links?.fiches[j.id]?.compte)));
	/** Without an account, so they can be shared. */
	const unlinked = $derived(others.filter((j) => j.id !== links?.moi && !links?.fiches[j.id]?.compte));
	const shareable = $derived((links?.proches ?? []).filter((p) => !linkInfo?.avec.includes(p.nom)));
	const isNamedLikeMe = (j: Player) => sameName(j.nom, app.account?.nom ?? '');
	/* The starting answers, to correct if needed. */
	// svelte-ignore state_referenced_locally
	const namesake = unlinked.find(isNamedLikeMe);
	let me = $state(namesake?.id ?? NEW);
	// svelte-ignore state_referenced_locally
	let answer = $state<'proche' | 'moi' | 'sans'>(linkInfo?.avec.length ? 'sans' : !links?.moi && isNamedLikeMe(player) ? 'moi' : 'proche');
	/** From the start, those who already played with this person. */
	// svelte-ignore state_referenced_locally
	const playedWith = new Set(
		matches.map((p) => p.participants.flatMap((x) => x.joueurs.map((j) => j.id))).filter((l) => l.includes(player.id)).flat()
	);
	// svelte-ignore state_referenced_locally
	let shared = $state<string[]>(unlinked.filter((j) => playedWith.has(j.id)).map((j) => j.id));
	const text = $derived(`Retrouvons nos parties sur Marquassin : ${link}`);

	async function attempt(f: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await f();
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}
	async function send(extra: object) {
		let self = others.find((j) => j.id === me);
		if (!links?.moi && !self) {
			self = newPlayer(app.account!.nom, players, newId(), { type: 'compte', id: app.account!.id });
			await (await app.store()).save('joueur', self);
			me = self.id;
		}
		await addToAccount([player, ...others.filter((j) => j.id === me || shared.includes(j.id))]);
		return callApi<{ code?: string }>('POST', '/liens/demander', { joueur: player.id, moi: links?.moi ? undefined : me, joueurs: shared.filter((x) => x !== me), ...extra });
	}
	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		return attempt(async () => {
			await send({ identifiant: identifier });
			asking = true;
			onInvited();
		});
	};
	async function createLink() {
		/* The code travels after the #: it never reaches the logs of the server. */
		link ||= `${location.origin}${resolve('/relier')}#code=${(await send({})).code}`;
	}
	/** The link says what is shared: another choice, another link. */
	function resetLink() {
		link = qrPath = '';
		showChannels = sent = false;
	}
	function onSent() {
		sent = true;
		onInvited();
	}
	const bySms = () =>
		attempt(async () => {
			await createLink();
			if (!navigator.share) return void (showChannels = true);
			try {
				await navigator.share({ title: 'Invitation Marquassin', text: 'Retrouvons nos parties sur Marquassin.', url: link });
				onSent();
			} catch (e) {
				/* Closed by the person: nothing was sent. Refused by the browser: the links take over. */
				if (!(e instanceof DOMException && e.name === 'AbortError')) showChannels = true;
			}
		});
	const showQr = () =>
		attempt(async () => {
			const [{ encode }] = await Promise.all([import('uqr'), createLink()]);
			const { data, size } = encode(link, { border: 2 });
			side = size;
			qrPath = data.map((l, y) => l.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
		});
	const shareWithFriend = (withId: { id: string; nom: string }) =>
		attempt(async () => {
			await addToAccount([player]);
			await callApi('POST', '/liens/partager', { joueur: player.id, avec: withId.id });
			messages.say(`${withId.nom} doit maintenant accepter, depuis sa page Joueurs.`);
		});
	const markMe = () =>
		attempt(async () => {
			await addToAccount([player]);
			await saveLinks(await callApi<Links>('POST', '/liens/moi', { joueur: player.id }));
			messages.say(`${player.nom}, c'est vous.`);
			onDone();
		});
	const separate = (j: Player) =>
		attempt(async () => {
			await saveLinks(await callApi<Links>('POST', '/liens/separer', { joueur: j.id }));
			messages.say(j.id === player.id ? "Ce joueur n'est plus vous." : `${j.nom} a de nouveau deux cartes.`);
		});
	const mergeWithOther = () =>
		attempt(async () => {
			const b = others.find((j) => j.id === other);
			if (!b) throw new Error('Choisissez la carte à réunir.');
			await mergePlayers(player, b);
			messages.say(`${player.nom} et ${b.nom} ne font plus qu'une carte.`);
			onDone();
		});
	const whereIs = (j: Player) => (j.partage.type === 'groupe' ? shareName(j.partage) : 'votre liste');
	const stop = () =>
		attempt(async () => {
			await saveLinks(await callApi<Links>('DELETE', `/liens/joueurs/${player.id}`));
			unlinking = false;
			messages.say('Le partage est arrêté.');
		});
</script>

{#if inviting}
	<section class="pile" aria-label="Inviter {player.nom}">
		{#if sent}
			<p role="status"><strong>Invitation envoyée.</strong> {player.nom} n'a plus qu'à toucher le lien. Vous n'avez rien d'autre à faire.</p>
			<button class="btn principal" type="button" onclick={onDone}>C'est fait</button>
		{:else}
			<p>{player.nom} retrouvera les parties jouées avec vous. Chacun verra les statistiques de l'autre.</p>
			{#if !links?.moi && !namesake && unlinked.length}
				<div class="champ">
					<label for="{id}-moi">Et vous, qui êtes-vous dans cette liste ?</label>
					<select id="{id}-moi" bind:value={me} onchange={resetLink}>
						<option value={NEW}>Pas dans la liste, m'ajouter</option>
						{#each unlinked as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
					</select>
				</div>
			{/if}
			{#if unlinked.some((j) => j.id !== me)}
				<fieldset onchange={resetLink}>
					<legend>Suivre aussi ensemble, sans compte pour eux</legend>
					{#each unlinked.filter((j) => j.id !== me) as j (j.id)}
						<label class="coche"><input type="checkbox" value={j.id} bind:group={shared} /><span>{j.nom}</span></label>
					{/each}
				</fieldset>
			{/if}
			<button class="btn principal" type="button" aria-disabled={busy} onclick={bySms}>{busy ? 'Un instant' : 'Envoyer par message'}</button>
			{#if showChannels && link}
				<div class="pile serre" role="status">
					<div class="rang">
						<a class="btn" href="https://wa.me/?text={encodeURIComponent(text)}" target="_blank" rel="noreferrer" onclick={onInvited}>WhatsApp</a>
						<a class="btn" href="sms:?&body={encodeURIComponent(text)}" onclick={onInvited}>SMS</a>
						<button class="btn" type="button" onclick={() => (onInvited(), copyText(link, 'Lien copié. Collez-le dans un message.', 'Copie refusée. Recopiez le lien à la main.'))}>Copier le lien</button>
					</div>
					<p class="lien">{link}</p>
				</div>
			{/if}
			{#if qrPath}
				<div class="scan" role="status">
					<svg viewBox="0 0 {side} {side}" role="img" aria-label="Code à scanner pour {player.nom}"><path d={qrPath} /></svg>
					<p>{player.nom} ouvre l'appareil photo de son téléphone et vise ce code.</p>
				</div>
			{:else}<button class="btn" type="button" aria-disabled={busy} onclick={showQr}>À côté de vous ? Montrer un code</button>{/if}
			<p class="discret">L'invitation vaut 7 jours, pour une seule personne.</p>
			<details>
				<summary>J'ai son identifiant</summary>
				{#if asking}
					<p role="status">Si cet identifiant existe, la demande est partie. {player.nom} la trouvera en haut de sa page Joueurs.</p>
				{:else}
					<form class="pile serre" onsubmit={submit}>
						<div class="champ">
							<label for="{id}-qui">Son identifiant</label>
							<input id="{id}-qui" bind:value={identifier} maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" aria-describedby="{id}-aide" />
							<p class="discret" id="{id}-aide">Par exemple Léa#2075. Il est affiché sur sa page Compte.</p>
						</div>
						<button class="btn" type="submit" aria-disabled={busy}>Envoyer la demande</button>
					</form>
				{/if}
			</details>
		{/if}
		{#if error}<p class="erreur" role="alert">{error}</p>{/if}
	</section>
{:else}
	<section class="pile serre" aria-labelledby="{id}-t">
		{#if !app.account}
			<h3 id="{id}-t">Jouer à plusieurs</h3>
			<p>Avec un compte, vous pouvez inviter {player.nom} : chacun retrouve les parties jouées ensemble.</p>
			<div><a class="btn" href={resolve('/compte')}>Ouvrir un compte</a></div>
		{:else if isMe}
			<h3 id="{id}-t">C'est vous</h3>
			<p>Vos parties vous suivent sur tous vos appareils.</p>
		{:else if friend}
			<h3 id="{id}-t">Vous êtes reliés</h3>
			<p>C'est {friend.nom}. Vos parties communes arrivent chez vous deux.</p>
		{:else if linkInfo?.compte}
			<h3 id="{id}-t">{player.nom} a son compte</h3>
			<p>Reliez-vous pour suivre vos parties communes.</p>
			<button class="btn principal" type="button" onclick={() => goTo('inviter')}>Inviter {player.nom}</button>
		{:else}
			<h3 id="{id}-t">Qui est-ce ?</h3>
			<div class="pile serre" role="radiogroup" aria-labelledby="{id}-t">
				{#each [['proche', 'Un proche', 'Il ou elle retrouve ses parties sur son téléphone'], ['moi', "C'est moi", 'Ses parties deviennent les vôtres'], ['sans', 'Un joueur sans compte', "Un enfant, un invité : rien à faire de son côté"]] as const as [v, t, d] (v)}
					<label class="role"><input type="radio" name="{id}-role" value={v} bind:group={answer} aria-describedby="{id}-{v}" aria-labelledby="{id}-{v}-t" /><strong id="{id}-{v}-t">{t}</strong><span class="discret" id="{id}-{v}">{d}</span></label>
				{/each}
			</div>
			{#if answer === 'proche'}
				<button class="btn principal" type="button" onclick={() => goTo('inviter')}>Inviter {player.nom}</button>
			{:else if answer === 'moi'}
				{#if player.partage.type === 'groupe'}<p>Vous serez relié aux membres du groupe qui se sont aussi reconnus : chacun verra les statistiques de l'autre et les parties jouées ensemble.</p>{/if}
				<button class="btn principal" type="button" aria-disabled={busy} onclick={markMe}>Oui, c'est moi</button>
			{:else}
				{#if linkInfo?.avec.length}<p>Vous suivez {player.nom} avec {joinNames(linkInfo.avec)}.</p>{/if}
				{#each shareable as p (p.id)}<button class="btn" type="button" disabled={busy} onclick={() => shareWithFriend(p)}>Suivre {player.nom} avec {p.nom}</button>{/each}
				{#if !shareable.length && !linkInfo?.avec.length}<p>Rien d'autre à faire : ses parties comptent déjà ici.</p>{/if}
			{/if}
		{/if}
		{#if error}<p class="erreur" role="alert">{error}</p>{/if}
	</section>
	<details>
		<summary>Plus d'options</summary>
		<div class="pile">
			{#if app.account}
				{#if player.partage.type === 'groupe'}<p>{shareName(player.partage)}.</p>{/if}
				{#if isMe}<div><button class="btn" type="button" disabled={busy} onclick={() => separate(player)}>Ce n'est pas moi</button></div>{/if}
				{#each merged as j (j.id)}
					<div class="rang"><span>Réuni avec {j.nom}, {whereIs(j)}</span><button class="btn" type="button" aria-label="Séparer {j.nom}, {whereIs(j)}" disabled={busy} onclick={() => separate(j)}>Séparer</button></div>
				{/each}
				{#if mergeable.length}
					<div class="champ">
						<label for="{id}-autre">{player.nom} a une autre carte ?</label>
						<select id="{id}-autre" bind:value={other}>
							<option value="">Choisir</option>
							{#each mergeable as j (j.id)}<option value={j.id}>{j.nom}, {whereIs(j)}</option>{/each}
						</select>
					</div>
					{#if other}
						<p class="discret">Leurs parties et leurs statistiques seront réunies. Aucune partie n'est modifiée, et vous pourrez les séparer.</p>
						<div><button class="btn" type="button" aria-disabled={busy} onclick={mergeWithOther}>Réunir les deux cartes</button></div>
					{/if}
				{/if}
				{#if friend || linkInfo?.avec.length}
					{#if unlinking}
						<div class="pile serre" role="alert">
							<p>Les nouvelles parties et les statistiques ne passeront plus{friend ? ', même celles des joueurs que vous partagez ensemble' : ''}. Chacun garde les feuilles déjà reçues.</p>
							<div class="rang">
								<button class="btn" type="button" onclick={() => (unlinking = false)}>Continuer le partage</button>
								<button class="btn danger" type="button" disabled={busy} onclick={stop}>Arrêter</button>
							</div>
						</div>
					{:else}<div><button class="btn" type="button" onclick={() => (unlinking = true)}>Ne plus partager</button></div>{/if}
				{/if}
			{/if}
			{@render children()}
		</div>
	</details>
{/if}

<style>
	.lien {
		overflow-wrap: anywhere;
		user-select: all;
		font-size: 0.875rem;
	}
	.role {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0 0.75rem;
		padding: 0.7rem 0.9rem;
		border: 2px solid var(--trait-doux);
		border-radius: var(--r2);
		cursor: pointer;
	}
	.role:has(:checked) {
		border-color: var(--encre);
		background: var(--tapis-creux);
	}
	.role input {
		grid-row: span 2;
		width: 1.4rem;
		height: 1.4rem;
		margin: 0;
		accent-color: var(--encre);
	}
	.role .discret {
		font-size: 0.9375rem;
	}
	.scan {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.scan svg {
		width: min(14rem, 100%);
		background: #fff;
		border-radius: var(--r1);
	}
	.scan path {
		fill: #000;
		shape-rendering: crispEdges;
	}
	summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		font-weight: 650;
		cursor: pointer;
	}
</style>
