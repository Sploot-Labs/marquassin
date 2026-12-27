<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { app, ecouterDocuments, messages, type Liens } from '#lib/etat/app.svelte.ts';
	import { apparence, COULEURS, ecrireDate, nomPartage } from '#lib/etat/outils.ts';
	import { AVATARS, avatarDe, RANGS_AVATARS, SYMBOLE_DE } from '#lib/etat/avatars.ts';
	import { cartes, cleCouple, doublon, lireBilans, listerParties, reunir } from '#lib/etat/liens.ts';
	import { direErreur } from '#lib/etat/api.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { bilanDe, reunirBilans, type Bilan } from '#lib/moteur/stats.ts';
	import { ecrireNombre, enumerer } from '#lib/moteur/textes.ts';
	import type { Joueur, Partie } from '#lib/moteur/types.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Icone from '#lib/composants/Icone.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';
	import Accepter from '#lib/liens/Accepter.svelte';
	import Relier from '#lib/liens/Relier.svelte';

	let joueurs = $state.raw<Joueur[] | null>(null);
	let parties = $state.raw<Partie[]>([]);
	/** Calculés par le serveur, avec les parties que je ne vois pas. */
	let recus = $state.raw<Record<string, Bilan>>({});
	let demande = $state.raw<Liens['demandes'][number] | null>(null);
	let reponse = $state(false);
	let edition = $state<{ joueur: Joueur | null; nom: string; couleur: string; symbole: string } | null>(null);
	let ouvert = $state(false);
	let erreur = $state('');
	let confirmer = $state(false);
	/** Ce que montre le dialogue : la fiche, l'invitation, ou le nom et l'avatar. */
	let vue = $state<'fiche' | 'inviter' | 'modifier'>('fiche');
	let ecran = $state<HTMLElement>();
	async function aller(v: typeof vue) {
		vue = v;
		await tick();
		ecran?.focus();
	}
	/** Invitations parties de cet appareil, jusqu'à leur expiration. */
	let invites = $state.raw<Record<string, number>>({});
	async function noterInvite(id: string) {
		invites = { ...invites, [id]: Date.now() + 7 * 86_400_000 };
		await (await app.depot()).regler('invites', invites);
	}
	/** Mes familles et groupes, avec la carte de chacun. */
	const familles = $derived(
		app.groupes.map((g) => {
			const ids = new Set((joueurs ?? []).filter((x) => x.partage.type === 'groupe' && x.partage.id === g.id).map((x) => app.liens?.alias[x.id] ?? x.id));
			return { ...g, joueurs: (joueurs ?? []).filter((x) => ids.has(x.id)) };
		})
	);

	const charger = async () => {
		const depot = await app.depot();
		const [j, p] = await Promise.all([depot.lister('joueur'), listerParties()]);
		parties = p;
		joueurs = j.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	};
	const liste = $derived(joueurs && cartes(joueurs));
	/** Couples dont on a dit que ce sont deux personnes, retenus sur cet appareil. */
	let refus = $state.raw<string[]>([]);
	const double = $derived(app.liens && liste ? doublon(liste, refus) : null);
	let erreurDouble = $state('');
	let occupe = $state(false);
	const ouEst = (j: Joueur) => (j.partage.type === 'groupe' ? `le ${nomPartage(j.partage).replace(/^Groupe/, 'groupe')}` : 'votre liste');
	async function repondreDouble(memes: boolean) {
		if (!double || occupe) return;
		occupe = true;
		erreurDouble = '';
		const [a, b] = double;
		try {
			if (memes) {
				await reunir(a, b);
				messages.dire(`${a.nom} n'a plus qu'une carte.`);
			} else {
				refus = [...refus, cleCouple(a, b)];
				await (await app.depot()).regler('distincts', refus);
			}
		} catch (e) {
			erreurDouble = direErreur(e);
		} finally {
			occupe = false;
		}
	}
	const bilans = $derived(
		new Map(
			(joueurs ?? []).map((j) => {
				const ids = new Set([j.id]);
				const recu = recus[j.id];
				/* Le serveur a compté les parties des comptes ; restent celles de l'appareil. */
				return [j.id, recu ? reunirBilans([recu, bilanDe(parties.filter((p) => p.partage.type === 'appareil'), ids)]) : bilanDe(parties, ids)];
			})
		)
	);
	function etatPartage(j: Joueur): string {
		const f = app.liens?.fiches[j.id];
		if (app.liens?.moi === j.id) return "C'est vous";
		if (app.liens?.proches.some((p) => p.id === f?.compte)) return 'Relié';
		if (f?.avec.length) return `Avec ${enumerer(f.avec)}`;
		if (app.liens && !f?.compte && (invites[j.id] ?? 0) > Date.now()) return 'Invitation envoyée';
		return j.partage.type === 'groupe' ? nomPartage(j.partage) : '';
	}
	$effect(() => {
		/* Un nouveau lien change les chiffres. */
		void app.liens;
		void lireBilans((b) => (recus = b)).catch(console.error);
		void charger().catch(console.error);
	});
	onMount(() => {
		void app.depot().then(async (d) => {
			refus = (await d.reglage<string[]>('distincts')) ?? [];
			invites = (await d.reglage<Record<string, number>>('invites')) ?? {};
		});
		return ecouterDocuments((t) => (t === 'joueur' || t === 'partie') && void charger());
	});
	function ouvrir(j: Joueur | null) {
		edition = { joueur: j, nom: j?.nom ?? '', ...(j ? { couleur: j.couleur, symbole: avatarDe(j.symbole) } : apparence(joueurs ?? [])) };
		erreur = '';
		confirmer = false;
		vue = j ? 'fiche' : 'modifier';
		ouvert = true;
	}
	async function garder(e: SubmitEvent) {
		e.preventDefault();
		if (!edition) return;
		const nom = edition.nom.trim();
		if (!nom) {
			erreur = 'Écrivez un nom, par exemple « Zoé ».';
			return;
		}
		const t = Date.now();
		const { joueur, couleur, symbole } = edition;
		const doc: Joueur = joueur
			? { ...$state.snapshot(joueur), nom, couleur, symbole, modifieLe: Math.max(t, joueur.modifieLe + 1) }
			: { id: nouvelId(), nom, couleur, symbole, partage: app.compte ? { type: 'compte', id: app.compte.id } : { type: 'appareil' }, creeLe: t, modifieLe: t };
		await (await app.depot()).enregistrer('joueur', doc);
		await charger();
		if (!joueur) return void (ouvert = false);
		edition = { joueur: doc, nom, couleur, symbole };
		await aller('fiche');
	}
	async function supprimer() {
		if (!edition?.joueur) return;
		await (await app.depot()).supprimer('joueur', edition.joueur.id);
		await charger();
		ouvert = false;
		messages.dire(`${edition.joueur.nom} est supprimé. Ses parties passées sont intactes.`);
	}
</script>

<svelte:head><title>Joueurs, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Joueurs</h1>
	{#each app.liens?.demandes ?? [] as d (d.id)}
		<div class="papier rang demande">
			<p>{d.relier ? `${d.de} veut relier son compte au vôtre.` : `${d.de} partage un joueur avec vous.`}</p>
			<button class="btn principal" type="button" onclick={() => { demande = d; reponse = true; }}>Répondre à {d.de}</button>
		</div>
	{/each}
	{#if double}
		<section class="papier pile serre" aria-labelledby="double">
			<h2 id="double">{double[0].nom} a deux cartes</h2>
			<p>Une dans {ouEst(double[0])}, une dans {ouEst(double[1])}. Si c'est la même personne, ses parties et ses statistiques seront réunies. Vous pourrez séparer les cartes.</p>
			{#if erreurDouble}<p class="erreur" role="alert">{erreurDouble}</p>{/if}
			<div class="rang">
				<button class="btn principal" type="button" aria-disabled={occupe} onclick={() => repondreDouble(true)}>C'est la même personne</button>
				<button class="btn" type="button" onclick={() => repondreDouble(false)}>Ce sont deux personnes</button>
			</div>
		</section>
	{/if}
	{#if joueurs?.length === 0}
		<p>Aucun joueur enregistré. Ajoutez les habitués de votre table, ils seront proposés à chaque partie.</p>
	{/if}
	<ul class="liste">
		{#each liste ?? [] as j (j.id)}
			{const b = $derived(bilans.get(j.id))}
			<li>
				<button class="carte" type="button" data-couleur={j.couleur} aria-labelledby="m-{j.id} n-{j.id} b-{j.id}" onclick={() => ouvrir(j)}>
					<Jeton {...j} grand />
					<span id="m-{j.id}" hidden>Fiche de</span>
					<strong id="n-{j.id}">{j.nom}</strong>
					<small id="b-{j.id}">
						{#if b?.parties}{b.victoires} victoire{b.victoires > 1 ? 's' : ''} sur {b.parties} partie{b.parties > 1 ? 's' : ''}{:else}Aucune partie terminée{/if}
						{#if etatPartage(j)}<br />{etatPartage(j)}{/if}
					</small>
				</button>
			</li>
		{/each}
	</ul>
	<div><button class="btn principal" type="button" onclick={() => ouvrir(null)}><Icone nom="plus" />Ajouter un joueur</button></div>
	{#if app.compte && joueurs}
		<section class="pile serre" aria-labelledby="familles">
			<h2 id="familles">Famille et amis</h2>
			{#each familles as g (g.id)}
				<div class="papier pile serre">
					<h3>{g.nom}</h3>
					{#if g.joueurs.length}<div class="rang visages" role="img" aria-label={enumerer(g.joueurs.map((x) => x.nom))}>{#each g.joueurs as x (x.id)}<Jeton {...x} grand />{/each}</div>{/if}
					<div><a class="btn" href="{resolve('/groupes')}?id={g.id}" aria-label="Voir le classement de {g.nom}">Voir le classement</a></div>
				</div>
			{:else}<p>Un groupe réunit une famille ou des amis : mêmes joueurs, mêmes parties, un seul classement.</p>{/each}
			<div><a class="btn" href="{resolve('/groupes')}#creer">{familles.length ? 'Créer ou rejoindre un autre groupe' : 'Créer ou rejoindre un groupe'}</a></div>
		</section>
	{/if}
</div>

<Dialogue titre="Invitation de {demande?.de ?? ''}" bind:ouvert={reponse}>
	{#if demande}<Accepter demande={{ id: demande.id }} fini={() => (reponse = false)} />{/if}
</Dialogue>

<Dialogue titre={!edition?.joueur ? 'Nouveau joueur' : vue === 'inviter' ? `Inviter ${edition.joueur.nom}` : vue === 'modifier' ? 'Nom et avatar' : edition.joueur.nom} bind:ouvert>
	{#if edition}
		<div class="pile" bind:this={ecran} tabindex="-1">
			{#if edition.joueur && vue !== 'fiche'}<div><button class="btn" type="button" onclick={() => aller('fiche')}>Retour</button></div>{/if}
			{#if vue !== 'inviter'}
				{const b = $derived(edition.joueur && bilans.get(edition.joueur.id))}
				<div class="visage">
					<Jeton couleur={edition.couleur} symbole={edition.symbole} grand />
					{#if vue === 'modifier'}<strong>{edition.nom || 'Joueur'}</strong>
					{:else}
						<p>{#if b?.parties}{b.victoires} victoire{b.victoires > 1 ? 's' : ''} sur {b.parties} partie{b.parties > 1 ? 's' : ''}{:else}Aucune partie terminée{/if}</p>
						<button class="btn" type="button" onclick={() => aller('modifier')}>Changer le nom ou l'avatar</button>
					{/if}
				</div>
			{/if}
			{#if edition.joueur && vue !== 'modifier'}
				{const j = $derived(edition.joueur)}
				{#key j.id}
					<Relier joueur={j} joueurs={joueurs ?? []} {parties} inviter={vue === 'inviter'} {aller} invite={() => void noterInvite(j.id)} fini={() => (ouvert = false)}>
						{#if confirmer}
							<div class="pile serre" role="alert">
								<p>Supprimer {j.nom} de la liste ? Ses parties passées gardent son nom.{app.liens?.fiches[j.id] ? ' Son partage s\'arrête aussi.' : ''}</p>
								<div class="rang">
									<button class="btn" type="button" onclick={() => (confirmer = false)}>Garder</button>
									<button class="btn danger" type="button" onclick={supprimer}>Supprimer définitivement</button>
								</div>
							</div>
						{:else}<div><button class="btn danger" type="button" onclick={() => (confirmer = true)}>Supprimer ce joueur</button></div>{/if}
					</Relier>
				{/key}
			{/if}
			{#if vue === 'modifier'}
				<form class="pile" onsubmit={garder} novalidate>
					<div class="champ">
						<label for="nom">Nom</label>
						<input id="nom" bind:value={edition.nom} maxlength="40" autocomplete="off" aria-invalid={erreur ? 'true' : undefined} aria-describedby={erreur ? 'e-nom' : undefined} />
						{#if erreur}<p class="erreur" id="e-nom" role="alert">{erreur}</p>{/if}
					</div>
					<fieldset>
						<legend><strong>Couleur</strong></legend>
						<div class="choix couleurs">
							{#each COULEURS as c (c)}
								<label class="bascule" data-couleur={c}><input type="radio" name="couleur" value={c} bind:group={edition.couleur} /><span><i>{#if app.daltonien}<Icone nom={SYMBOLE_DE[c] ?? 'rond'} taille={1} />{/if}</i>{c}</span></label>
							{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend><strong>Animal</strong></legend>
						<div class="choix animaux" data-couleur={edition.couleur}>
							{#each RANGS_AVATARS as a (a)}
								<label class="bascule"><input type="radio" name="animal" value={a} aria-label={AVATARS[a]} bind:group={edition.symbole} /><span><Jeton couleur={edition.couleur} symbole={a} grand /></span></label>
							{/each}
						</div>
					</fieldset>
					<button class="btn principal" type="submit">Enregistrer</button>
				</form>
			{/if}
			{#if vue === 'fiche'}
				{#if edition.joueur}
					{const b = $derived(bilans.get(edition.joueur.id))}
					{#if b?.parties}
						<section class="pile serre" aria-labelledby="ses-jeux">
							<h3 id="ses-jeux">Ses jeux</h3>
							<ul class="pile serre">
								{#each b.jeux as x (x.id)}
									<li><strong>{x.nom}</strong><br />{x.victoires} victoire{x.victoires > 1 ? 's' : ''} sur {x.parties} partie{x.parties > 1 ? 's' : ''}{#if x.record}, record {ecrireNombre(x.record.score)} le {ecrireDate(x.record.le)}{/if}</li>
								{/each}
							</ul>
						</section>
					{/if}
				{/if}
			{/if}
		</div>
	{/if}
</Dialogue>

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
	/* Une carte à la couleur du joueur, son animal en grand. */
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
	/* Le symbole dit la couleur, la même pour les 36. */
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
