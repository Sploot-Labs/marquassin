<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { listMatches } from '#lib/domains/match/services/list.ts';
	import { COLORS, pickAppearance } from '#lib/domains/players/model/appearance.ts';
	import { AVATAR_NAMES, avatarOf, AVATARS, COLOR_SYMBOLS } from '#lib/domains/players/model/avatars.ts';
	import type { Links } from '#lib/domains/players/model/links.ts';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import { findDuplicate, pairKey, visibleCards } from '#lib/domains/players/services/duplicates.ts';
	import { mergePlayers } from '#lib/domains/players/services/links.ts';
	import { mergeRecords, playerRecord, type PlayerRecord } from '#lib/domains/stats/model/stats.ts';
	import { loadRecords } from '#lib/domains/stats/services/records.ts';
	import { errorText } from '#lib/shared/api.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { formatDate, formatNumber, joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import { onDocumentChange } from '#lib/shared/storage/changes.ts';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Token from '#lib/domains/players/components/Token.svelte';
	import AcceptLink from '#lib/domains/players/components/AcceptLink.svelte';
	import LinkPlayer from '#lib/domains/players/components/LinkPlayer.svelte';

	let players = $state.raw<Player[] | null>(null);
	let matches = $state.raw<Match[]>([]);
	/** Computed by the server, with the matches I cannot see. */
	let serverRecords = $state.raw<Record<string, PlayerRecord>>({});
	let incoming = $state.raw<Links['demandes'][number] | null>(null);
	let answering = $state(false);
	let editing = $state<{ player: Player | null; name: string; color: string; symbol: string } | null>(null);
	let open = $state(false);
	let error = $state('');
	let confirming = $state(false);
	/** What the dialog shows: the player, the invitation, or the name and avatar. */
	let view = $state<'fiche' | 'inviter' | 'modifier'>('fiche');
	let dialogBody = $state<HTMLElement>();
	async function goTo(v: typeof view) {
		view = v;
		await tick();
		dialogBody?.focus();
	}
	/** Invitations sent from this device, until they expire. */
	let invites = $state.raw<Record<string, number>>({});
	async function rememberInvite(id: string) {
		invites = { ...invites, [id]: Date.now() + 7 * 86_400_000 };
		await (await app.store()).setSetting('invites', invites);
	}
	/** My families and groups, with everyone's card. */
	const familyCards = $derived(
		app.groups.map((g) => {
			const ids = new Set((players ?? []).filter((x) => x.partage.type === 'groupe' && x.partage.id === g.id).map((x) => app.links?.alias[x.id] ?? x.id));
			return { ...g, players: (players ?? []).filter((x) => ids.has(x.id)) };
		})
	);

	const load = async () => {
		const store = await app.store();
		const [j, p] = await Promise.all([store.list('joueur'), listMatches()]);
		matches = p;
		players = j.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	};
	const list = $derived(players && visibleCards(players));
	/** Pairs said to be two people, remembered on this device. */
	let dismissed = $state.raw<string[]>([]);
	const duplicate = $derived(app.links && list ? findDuplicate(list, dismissed) : null);
	let duplicateError = $state('');
	let busy = $state(false);
	const whereIs = (j: Player) => (j.partage.type === 'groupe' ? `le ${shareName(j.partage).replace(/^Groupe/, 'groupe')}` : 'votre liste');
	async function answerDuplicate(same: boolean) {
		if (!duplicate || busy) return;
		busy = true;
		duplicateError = '';
		const [a, b] = duplicate;
		try {
			if (same) {
				await mergePlayers(a, b);
				messages.say(`${a.nom} n'a plus qu'une carte.`);
			} else {
				dismissed = [...dismissed, pairKey(a, b)];
				await (await app.store()).setSetting('distincts', dismissed);
			}
		} catch (e) {
			duplicateError = errorText(e);
		} finally {
			busy = false;
		}
	}
	const records = $derived(
		new Map(
			(players ?? []).map((j) => {
				const ids = new Set([j.id]);
				const serverRecord = serverRecords[j.id];
				/* The server counted the matches of the accounts; those of the device are left. */
				return [j.id, serverRecord ? mergeRecords([serverRecord, playerRecord(matches.filter((p) => p.partage.type === 'appareil'), ids)]) : playerRecord(matches, ids)];
			})
		)
	);
	function shareText(j: Player): string {
		const f = app.links?.fiches[j.id];
		if (app.links?.moi === j.id) return "C'est vous";
		if (app.links?.proches.some((p) => p.id === f?.compte)) return 'Relié';
		if (f?.avec.length) return `Avec ${joinNames(f.avec)}`;
		if (app.links && !f?.compte && (invites[j.id] ?? 0) > Date.now()) return 'Invitation envoyée';
		return j.partage.type === 'groupe' ? shareName(j.partage) : '';
	}
	$effect(() => {
		/* A new link changes the figures. */
		void app.links;
		void loadRecords((b) => (serverRecords = b)).catch(console.error);
		void load().catch(console.error);
	});
	onMount(() => {
		void app.store().then(async (d) => {
			dismissed = (await d.getSetting<string[]>('distincts')) ?? [];
			invites = (await d.getSetting<Record<string, number>>('invites')) ?? {};
		});
		return onDocumentChange((t) => (t === 'joueur' || t === 'partie') && void load());
	});
	function openEditor(j: Player | null) {
		const { couleur: color, symbole: symbol } = j ?? pickAppearance(players ?? []);
		editing = { player: j, name: j?.nom ?? '', color, symbol: avatarOf(symbol) };
		error = '';
		confirming = false;
		view = j ? 'fiche' : 'modifier';
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!editing) return;
		const name = editing.name.trim();
		if (!name) {
			error = 'Écrivez un nom, par exemple « Zoé ».';
			return;
		}
		const t = Date.now();
		const { player, color, symbol } = editing;
		const doc: Player = player
			? { ...$state.snapshot(player), nom: name, couleur: color, symbole: symbol, modifieLe: Math.max(t, player.modifieLe + 1) }
			: { id: newId(), nom: name, couleur: color, symbole: symbol, partage: app.account ? { type: 'compte', id: app.account.id } : { type: 'appareil' }, creeLe: t, modifieLe: t };
		await (await app.store()).save('joueur', doc);
		await load();
		if (!player) return void (open = false);
		editing = { player: doc, name, color, symbol };
		await goTo('fiche');
	}
	async function deletePlayer() {
		if (!editing?.player) return;
		await (await app.store()).delete('joueur', editing.player.id);
		await load();
		open = false;
		messages.say(`${editing.player.nom} est supprimé. Ses parties passées sont intactes.`);
	}
</script>

<svelte:head><title>Joueurs, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Joueurs</h1>
	{#each app.links?.demandes ?? [] as d (d.id)}
		<div class="papier rang demande">
			<p>{d.relier ? `${d.de} veut relier son compte au vôtre.` : `${d.de} partage un joueur avec vous.`}</p>
			<button class="btn principal" type="button" onclick={() => { incoming = d; answering = true; }}>Répondre à {d.de}</button>
		</div>
	{/each}
	{#if duplicate}
		<section class="papier pile serre" aria-labelledby="double">
			<h2 id="double">{duplicate[0].nom} a deux cartes</h2>
			<p>Une dans {whereIs(duplicate[0])}, une dans {whereIs(duplicate[1])}. Si c'est la même personne, ses parties et ses statistiques seront réunies. Vous pourrez séparer les cartes.</p>
			{#if duplicateError}<p class="erreur" role="alert">{duplicateError}</p>{/if}
			<div class="rang">
				<button class="btn principal" type="button" aria-disabled={busy} onclick={() => answerDuplicate(true)}>C'est la même personne</button>
				<button class="btn" type="button" onclick={() => answerDuplicate(false)}>Ce sont deux personnes</button>
			</div>
		</section>
	{/if}
	{#if players?.length === 0}
		<p>Aucun joueur enregistré. Ajoutez les habitués de votre table, ils seront proposés à chaque partie.</p>
	{/if}
	<ul class="liste">
		{#each list ?? [] as j (j.id)}
			{const b = $derived(records.get(j.id))}
			<li>
				<button class="carte" type="button" data-couleur={j.couleur} aria-labelledby="m-{j.id} n-{j.id} b-{j.id}" onclick={() => openEditor(j)}>
					<Token {...j} large />
					<span id="m-{j.id}" hidden>Fiche de</span>
					<strong id="n-{j.id}">{j.nom}</strong>
					<small id="b-{j.id}">
						{#if b?.parties}{b.victoires} victoire{b.victoires > 1 ? 's' : ''} sur {b.parties} partie{b.parties > 1 ? 's' : ''}{:else}Aucune partie terminée{/if}
						{#if shareText(j)}<br />{shareText(j)}{/if}
					</small>
				</button>
			</li>
		{/each}
	</ul>
	<div><button class="btn principal" type="button" onclick={() => openEditor(null)}><Icon name="plus" />Ajouter un joueur</button></div>
	{#if app.account && players}
		<section class="pile serre" aria-labelledby="familles">
			<h2 id="familles">Famille et amis</h2>
			{#each familyCards as g (g.id)}
				<div class="papier pile serre">
					<h3>{g.nom}</h3>
					{#if g.players.length}<div class="rang visages" role="img" aria-label={joinNames(g.players.map((x) => x.nom))}>{#each g.players as x (x.id)}<Token {...x} large />{/each}</div>{/if}
					<div><a class="btn" href="{resolve('/groupes')}?id={g.id}" aria-label="Voir le classement de {g.nom}">Voir le classement</a></div>
				</div>
			{:else}<p>Un groupe réunit une famille ou des amis : mêmes joueurs, mêmes parties, un seul classement.</p>{/each}
			<div><a class="btn" href="{resolve('/groupes')}#creer">{familyCards.length ? 'Créer ou rejoindre un autre groupe' : 'Créer ou rejoindre un groupe'}</a></div>
		</section>
	{/if}
</div>

<Dialog title="Invitation de {incoming?.de ?? ''}" bind:open={answering}>
	{#if incoming}<AcceptLink invite={{ id: incoming.id }} onDone={() => (answering = false)} />{/if}
</Dialog>

<Dialog title={!editing?.player ? 'Nouveau joueur' : view === 'inviter' ? `Inviter ${editing.player.nom}` : view === 'modifier' ? 'Nom et avatar' : editing.player.nom} bind:open>
	{#if editing}
		<div class="pile" bind:this={dialogBody} tabindex="-1">
			{#if editing.player && view !== 'fiche'}<div><button class="btn" type="button" onclick={() => goTo('fiche')}>Retour</button></div>{/if}
			{#if view !== 'inviter'}
				{const b = $derived(editing.player && records.get(editing.player.id))}
				<div class="visage">
					<Token couleur={editing.color} symbole={editing.symbol} large />
					{#if view === 'modifier'}<strong>{editing.name || 'Joueur'}</strong>
					{:else}
						<p>{#if b?.parties}{b.victoires} victoire{b.victoires > 1 ? 's' : ''} sur {b.parties} partie{b.parties > 1 ? 's' : ''}{:else}Aucune partie terminée{/if}</p>
						<button class="btn" type="button" onclick={() => goTo('modifier')}>Changer le nom ou l'avatar</button>
					{/if}
				</div>
			{/if}
			{#if editing.player && view !== 'modifier'}
				{const j = $derived(editing.player)}
				{#key j.id}
					<LinkPlayer player={j} players={players ?? []} {matches} inviting={view === 'inviter'} {goTo} onInvited={() => void rememberInvite(j.id)} onDone={() => (open = false)}>
						{#if confirming}
							<div class="pile serre" role="alert">
								<p>Supprimer {j.nom} de la liste ? Ses parties passées gardent son nom.{app.links?.fiches[j.id] ? ' Son partage s\'arrête aussi.' : ''}</p>
								<div class="rang">
									<button class="btn" type="button" onclick={() => (confirming = false)}>Garder</button>
									<button class="btn danger" type="button" onclick={deletePlayer}>Supprimer définitivement</button>
								</div>
							</div>
						{:else}<div><button class="btn danger" type="button" onclick={() => (confirming = true)}>Supprimer ce joueur</button></div>{/if}
					</LinkPlayer>
				{/key}
			{/if}
			{#if view === 'modifier'}
				<form class="pile" onsubmit={save} novalidate>
					<div class="champ">
						<label for="nom">Nom</label>
						<input id="nom" bind:value={editing.name} maxlength="40" autocomplete="off" aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'e-nom' : undefined} />
						{#if error}<p class="erreur" id="e-nom" role="alert">{error}</p>{/if}
					</div>
					<fieldset>
						<legend><strong>Couleur</strong></legend>
						<div class="choix couleurs">
							{#each COLORS as c (c)}
								<label class="bascule" data-couleur={c}><input type="radio" name="couleur" value={c} bind:group={editing.color} /><span><i>{#if app.colorBlind}<Icon name={COLOR_SYMBOLS[c] ?? 'rond'} size={1} />{/if}</i>{c}</span></label>
							{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend><strong>Animal</strong></legend>
						<div class="choix animaux" data-couleur={editing.color}>
							{#each AVATAR_NAMES as a (a)}
								<label class="bascule"><input type="radio" name="animal" value={a} aria-label={AVATARS[a]} bind:group={editing.symbol} /><span><Token couleur={editing.color} symbole={a} large /></span></label>
							{/each}
						</div>
					</fieldset>
					<button class="btn principal" type="submit">Enregistrer</button>
				</form>
			{/if}
			{#if view === 'fiche'}
				{#if editing.player}
					{const b = $derived(records.get(editing.player.id))}
					{#if b?.parties}
						<section class="pile serre" aria-labelledby="ses-jeux">
							<h3 id="ses-jeux">Ses jeux</h3>
							<ul class="pile serre">
								{#each b.jeux as x (x.id)}
									<li><strong>{x.nom}</strong><br />{x.victoires} victoire{x.victoires > 1 ? 's' : ''} sur {x.parties} partie{x.parties > 1 ? 's' : ''}{#if x.record}, record {formatNumber(x.record.score)} le {formatDate(x.record.le)}{/if}</li>
								{/each}
							</ul>
						</section>
					{/if}
				{/if}
			{/if}
		</div>
	{/if}
</Dialog>

<style>
	.demande {
		justify-content: space-between;
	}
	.visages {
		gap: 0.4rem;
	}
	.visage {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.visage :global(.jeton) {
		font-size: 3rem;
	}
	[tabindex='-1']:focus {
		outline: none;
	}
	.liste {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr));
	}
	.liste li {
		display: grid;
	}
	/* A card in the colour of the player, with their animal in large. */
	.carte {
		position: relative;
		isolation: isolate;
		overflow: hidden;
		display: grid;
		justify-items: center;
		align-content: start;
		gap: 0.15rem;
		width: 100%;
		min-height: 9rem;
		padding: 0.9rem;
		border: 1px solid transparent;
		border-radius: var(--r2);
		background: var(--joueur);
		color: #fff;
		text-align: center;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 13 4 4;
		--jeton-fond: transparent;
	}
	.carte strong {
		margin-top: auto;
		padding-top: 0.25rem;
		font-size: 1.25rem;
		font-weight: 780;
		letter-spacing: -0.01em;
		line-height: 1.15;
	}
	button.carte {
		grid-template-rows: auto 1fr auto;
	}
	button.carte strong {
		align-self: end;
	}
	button.carte:active {
		transform: scale(0.98);
	}
	small {
		font-size: 0.875rem;
		line-height: 1.3;
	}
	.carte :global(.jeton) {
		font-size: 2.5rem;
	}
	.choix {
		display: grid;
		gap: 0.375rem;
		grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
	}
	.animaux {
		grid-template-columns: repeat(auto-fill, minmax(3.5rem, 1fr));
	}
	/* The symbol tells the colour, the same for all 36. */
	.animaux :global(.signe) {
		display: none;
	}
	.animaux .bascule > span {
		padding: 0.2rem;
		border-radius: 50%;
		justify-self: center;
		--jeton-fond: transparent;
	}
	.couleurs .bascule > span {
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.6rem 0.1rem 0.45rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.choix input:checked + span {
		background: var(--joueur);
		color: #fff;
	}
	i {
		display: grid;
		place-items: center;
		color: #fff;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 50%;
		background: var(--joueur);
	}
	input:checked + span i {
		background: #fff;
		color: var(--joueur);
	}
	legend {
		padding-bottom: 0.35rem;
	}
	@media (min-width: 48rem) {
		.liste {
			grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		}
	}
</style>
