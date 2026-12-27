<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, messages, type Liens } from '#lib/etat/app.svelte.ts';
	import { cartes, garderLiens, memeNom, mettreAuCompte, reunir } from '#lib/etat/liens.ts';
	import { copier, nomPartage, nouveauJoueur } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Joueur, Partie } from '#lib/moteur/types.ts';

	/** Sur la fiche d'un joueur, une seule question : qui est-ce ? */
	let {
		joueur,
		joueurs,
		parties,
		inviter,
		aller,
		invite,
		fini,
		children
	}: {
		joueur: Joueur;
		joueurs: Joueur[];
		parties: Partie[];
		/** Vrai sur l'écran d'invitation. */
		inviter: boolean;
		aller: (vue: 'fiche' | 'inviter') => void;
		/** L'invitation est partie. */
		invite: () => void;
		fini: () => void;
		/** Ce qui s'ajoute sous « Plus ». */
		children: Snippet;
	} = $props();

	const id = $props.id();
	const NOUVEAU = '+';
	let autre = $state('');
	let arret = $state(false);
	let identifiant = $state('');
	let lien = $state('');
	let carre = $state('');
	let cote = $state(0);
	let canaux = $state(false);
	let envoyee = $state(false);
	let erreur = $state('');
	let occupe = $state(false);
	let demande = $state(false);

	const liens = $derived(app.liens);
	const fiche = $derived(liens?.fiches[joueur.id]);
	const proche = $derived(fiche?.compte ? liens?.proches.find((p) => p.id === fiche.compte) : undefined);
	const autres = $derived(cartes(joueurs).filter((j) => j.id !== joueur.id));
	/** Les cartes réunies à celle-ci. */
	const reunis = $derived(joueurs.filter((j) => liens?.alias[j.id] === joueur.id));
	const estMoi = $derived(liens?.moi === joueur.id);
	/** Deux comptes différents sont deux personnes. */
	const reunissables = $derived(autres.filter((j) => !(fiche?.compte && liens?.fiches[j.id]?.compte)));
	/** Sans compte, donc partageables. */
	const libres = $derived(autres.filter((j) => j.id !== liens?.moi && !liens?.fiches[j.id]?.compte));
	const aQui = $derived((liens?.proches ?? []).filter((p) => !fiche?.avec.includes(p.nom)));
	const nomme = (j: Joueur) => memeNom(j.nom, app.compte?.nom ?? '');
	/* Les réponses de départ, à corriger au besoin. */
	// svelte-ignore state_referenced_locally
	const monNom = libres.find(nomme);
	let moi = $state(monNom?.id ?? NOUVEAU);
	// svelte-ignore state_referenced_locally
	let role = $state<'proche' | 'moi' | 'sans'>(fiche?.avec.length ? 'sans' : !liens?.moi && nomme(joueur) ? 'moi' : 'proche');
	/** D'emblée, ceux qui ont déjà joué avec cette personne. */
	// svelte-ignore state_referenced_locally
	const ensemble = new Set(
		parties.map((p) => p.participants.flatMap((x) => x.joueurs.map((j) => j.id))).filter((l) => l.includes(joueur.id)).flat()
	);
	// svelte-ignore state_referenced_locally
	let partages = $state<string[]>(libres.filter((j) => ensemble.has(j.id)).map((j) => j.id));
	const texte = $derived(`Retrouvons nos parties sur Marquassin : ${lien}`);

	async function tenter(f: () => Promise<void>) {
		if (occupe) return;
		occupe = true;
		erreur = '';
		try {
			await f();
		} catch (e) {
			erreur = direErreur(e);
		} finally {
			occupe = false;
		}
	}
	async function envoyer(plus: object) {
		let moiMeme = autres.find((j) => j.id === moi);
		if (!liens?.moi && !moiMeme) {
			moiMeme = nouveauJoueur(app.compte!.nom, joueurs, nouvelId(), { type: 'compte', id: app.compte!.id });
			await (await app.depot()).enregistrer('joueur', moiMeme);
			moi = moiMeme.id;
		}
		await mettreAuCompte([joueur, ...autres.filter((j) => j.id === moi || partages.includes(j.id))]);
		return appeler<{ code?: string }>('POST', '/liens/demander', { joueur: joueur.id, moi: liens?.moi ? undefined : moi, joueurs: partages.filter((x) => x !== moi), ...plus });
	}
	const demander = (e: SubmitEvent) => {
		e.preventDefault();
		return tenter(async () => {
			await envoyer({ identifiant });
			demande = true;
			invite();
		});
	};
	async function creerLien() {
		/* Le code voyage après le # : il n'atteint jamais les journaux du serveur. */
		lien ||= `${location.origin}${resolve('/relier')}#code=${(await envoyer({})).code}`;
	}
	/** Le lien dit ce qui est partagé : un autre choix, un autre lien. */
	function changer() {
		lien = carre = '';
		canaux = envoyee = false;
	}
	function partie() {
		envoyee = true;
		invite();
	}
	const parMessage = () =>
		tenter(async () => {
			await creerLien();
			if (!navigator.share) return void (canaux = true);
			try {
				await navigator.share({ title: 'Invitation Marquassin', text: 'Retrouvons nos parties sur Marquassin.', url: lien });
				partie();
			} catch (e) {
				/* Refermé par la personne : rien n'est parti. Refusé par le navigateur : les liens prennent le relais. */
				if (!(e instanceof DOMException && e.name === 'AbortError')) canaux = true;
			}
		});
	const scanner = () =>
		tenter(async () => {
			const [{ encode }] = await Promise.all([import('uqr'), creerLien()]);
			const { data, size } = encode(lien, { border: 2 });
			cote = size;
			carre = data.map((l, y) => l.map((noir, x) => (noir ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
		});
	const partager = (avec: { id: string; nom: string }) =>
		tenter(async () => {
			await mettreAuCompte([joueur]);
			await appeler('POST', '/liens/partager', { joueur: joueur.id, avec: avec.id });
			messages.dire(`${avec.nom} doit maintenant accepter, depuis sa page Joueurs.`);
		});
	const moiIci = () =>
		tenter(async () => {
			await mettreAuCompte([joueur]);
			await garderLiens(await appeler<Liens>('POST', '/liens/moi', { joueur: joueur.id }));
			messages.dire(`${joueur.nom}, c'est vous.`);
			fini();
		});
	const separer = (j: Joueur) =>
		tenter(async () => {
			await garderLiens(await appeler<Liens>('POST', '/liens/separer', { joueur: j.id }));
			messages.dire(j.id === joueur.id ? "Ce joueur n'est plus vous." : `${j.nom} a de nouveau deux cartes.`);
		});
	const fusionner = () =>
		tenter(async () => {
			const b = autres.find((j) => j.id === autre);
			if (!b) throw new Error('Choisissez la carte à réunir.');
			await reunir(joueur, b);
			messages.dire(`${joueur.nom} et ${b.nom} ne font plus qu'une carte.`);
			fini();
		});
	const ouEst = (j: Joueur) => (j.partage.type === 'groupe' ? nomPartage(j.partage) : 'votre liste');
	const arreter = () =>
		tenter(async () => {
			await garderLiens(await appeler<Liens>('DELETE', `/liens/joueurs/${joueur.id}`));
			arret = false;
			messages.dire('Le partage est arrêté.');
		});
</script>

{#if inviter}
	<section class="pile" aria-label="Inviter {joueur.nom}">
		{#if envoyee}
			<p role="status"><strong>Invitation envoyée.</strong> {joueur.nom} n'a plus qu'à toucher le lien. Vous n'avez rien d'autre à faire.</p>
			<button class="btn principal" type="button" onclick={fini}>C'est fait</button>
		{:else}
			<p>{joueur.nom} retrouvera les parties jouées avec vous. Chacun verra les statistiques de l'autre.</p>
			{#if !liens?.moi && !monNom && libres.length}
				<div class="champ">
					<label for="{id}-moi">Et vous, qui êtes-vous dans cette liste ?</label>
					<select id="{id}-moi" bind:value={moi} onchange={changer}>
						<option value={NOUVEAU}>Pas dans la liste, m'ajouter</option>
						{#each libres as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
					</select>
				</div>
			{/if}
			{#if libres.some((j) => j.id !== moi)}
				<fieldset onchange={changer}>
					<legend>Suivre aussi ensemble, sans compte pour eux</legend>
					{#each libres.filter((j) => j.id !== moi) as j (j.id)}
						<label class="coche"><input type="checkbox" value={j.id} bind:group={partages} /><span>{j.nom}</span></label>
					{/each}
				</fieldset>
			{/if}
			<button class="btn principal" type="button" aria-disabled={occupe} onclick={parMessage}>{occupe ? 'Un instant' : 'Envoyer par message'}</button>
			{#if canaux && lien}
				<div class="pile serre" role="status">
					<div class="rang">
						<a class="btn" href="https://wa.me/?text={encodeURIComponent(texte)}" target="_blank" rel="noreferrer" onclick={invite}>WhatsApp</a>
						<a class="btn" href="sms:?&body={encodeURIComponent(texte)}" onclick={invite}>SMS</a>
						<button class="btn" type="button" onclick={() => (invite(), copier(lien, 'Lien copié. Collez-le dans un message.', 'Copie refusée. Recopiez le lien à la main.'))}>Copier le lien</button>
					</div>
					<p class="lien">{lien}</p>
				</div>
			{/if}
			{#if carre}
				<div class="scan" role="status">
					<svg viewBox="0 0 {cote} {cote}" role="img" aria-label="Code à scanner pour {joueur.nom}"><path d={carre} /></svg>
					<p>{joueur.nom} ouvre l'appareil photo de son téléphone et vise ce code.</p>
				</div>
			{:else}<button class="btn" type="button" aria-disabled={occupe} onclick={scanner}>À côté de vous ? Montrer un code</button>{/if}
			<p class="discret">L'invitation vaut 7 jours, pour une seule personne.</p>
			<details>
				<summary>J'ai son identifiant</summary>
				{#if demande}
					<p role="status">Si cet identifiant existe, la demande est partie. {joueur.nom} la trouvera en haut de sa page Joueurs.</p>
				{:else}
					<form class="pile serre" onsubmit={demander}>
						<div class="champ">
							<label for="{id}-qui">Son identifiant</label>
							<input id="{id}-qui" bind:value={identifiant} maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" aria-describedby="{id}-aide" />
							<p class="discret" id="{id}-aide">Par exemple Léa#2075. Il est affiché sur sa page Compte.</p>
						</div>
						<button class="btn" type="submit" aria-disabled={occupe}>Envoyer la demande</button>
					</form>
				{/if}
			</details>
		{/if}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	</section>
{:else}
	<section class="pile serre" aria-labelledby="{id}-t">
		{#if !app.compte}
			<h3 id="{id}-t">Jouer à plusieurs</h3>
			<p>Avec un compte, vous pouvez inviter {joueur.nom} : chacun retrouve les parties jouées ensemble.</p>
			<div><a class="btn" href={resolve('/compte')}>Ouvrir un compte</a></div>
		{:else if estMoi}
			<h3 id="{id}-t">C'est vous</h3>
			<p>Vos parties vous suivent sur tous vos appareils.</p>
		{:else if proche}
			<h3 id="{id}-t">Vous êtes reliés</h3>
			<p>C'est {proche.nom}. Vos parties communes arrivent chez vous deux.</p>
		{:else if fiche?.compte}
			<h3 id="{id}-t">{joueur.nom} a son compte</h3>
			<p>Reliez-vous pour suivre vos parties communes.</p>
			<button class="btn principal" type="button" onclick={() => aller('inviter')}>Inviter {joueur.nom}</button>
		{:else}
			<h3 id="{id}-t">Qui est-ce ?</h3>
			<div class="pile serre" role="radiogroup" aria-labelledby="{id}-t">
				{#each [['proche', 'Un proche', 'Il ou elle retrouve ses parties sur son téléphone'], ['moi', "C'est moi", 'Ses parties deviennent les vôtres'], ['sans', 'Un joueur sans compte', "Un enfant, un invité : rien à faire de son côté"]] as const as [v, t, d] (v)}
					<label class="role"><input type="radio" name="{id}-role" value={v} bind:group={role} aria-describedby="{id}-{v}" aria-labelledby="{id}-{v}-t" /><strong id="{id}-{v}-t">{t}</strong><span class="discret" id="{id}-{v}">{d}</span></label>
				{/each}
			</div>
			{#if role === 'proche'}
				<button class="btn principal" type="button" onclick={() => aller('inviter')}>Inviter {joueur.nom}</button>
			{:else if role === 'moi'}
				{#if joueur.partage.type === 'groupe'}<p>Vous serez relié aux membres du groupe qui se sont aussi reconnus : chacun verra les statistiques de l'autre et les parties jouées ensemble.</p>{/if}
				<button class="btn principal" type="button" aria-disabled={occupe} onclick={moiIci}>Oui, c'est moi</button>
			{:else}
				{#if fiche?.avec.length}<p>Vous suivez {joueur.nom} avec {enumerer(fiche.avec)}.</p>{/if}
				{#each aQui as p (p.id)}<button class="btn" type="button" disabled={occupe} onclick={() => partager(p)}>Suivre {joueur.nom} avec {p.nom}</button>{/each}
				{#if !aQui.length && !fiche?.avec.length}<p>Rien d'autre à faire : ses parties comptent déjà ici.</p>{/if}
			{/if}
		{/if}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	</section>
	<details>
		<summary>Plus d'options</summary>
		<div class="pile">
			{#if app.compte}
				{#if joueur.partage.type === 'groupe'}<p>{nomPartage(joueur.partage)}.</p>{/if}
				{#if estMoi}<div><button class="btn" type="button" disabled={occupe} onclick={() => separer(joueur)}>Ce n'est pas moi</button></div>{/if}
				{#each reunis as j (j.id)}
					<div class="rang"><span>Réuni avec {j.nom}, {ouEst(j)}</span><button class="btn" type="button" aria-label="Séparer {j.nom}, {ouEst(j)}" disabled={occupe} onclick={() => separer(j)}>Séparer</button></div>
				{/each}
				{#if reunissables.length}
					<div class="champ">
						<label for="{id}-autre">{joueur.nom} a une autre carte ?</label>
						<select id="{id}-autre" bind:value={autre}>
							<option value="">Choisir</option>
							{#each reunissables as j (j.id)}<option value={j.id}>{j.nom}, {ouEst(j)}</option>{/each}
						</select>
					</div>
					{#if autre}
						<p class="discret">Leurs parties et leurs statistiques seront réunies. Aucune partie n'est modifiée, et vous pourrez les séparer.</p>
						<div><button class="btn" type="button" aria-disabled={occupe} onclick={fusionner}>Réunir les deux cartes</button></div>
					{/if}
				{/if}
				{#if proche || fiche?.avec.length}
					{#if arret}
						<div class="pile serre" role="alert">
							<p>Les nouvelles parties et les statistiques ne passeront plus{proche ? ', même celles des joueurs que vous partagez ensemble' : ''}. Chacun garde les feuilles déjà reçues.</p>
							<div class="rang">
								<button class="btn" type="button" onclick={() => (arret = false)}>Continuer le partage</button>
								<button class="btn danger" type="button" disabled={occupe} onclick={arreter}>Arrêter</button>
							</div>
						</div>
					{:else}<div><button class="btn" type="button" onclick={() => (arret = true)}>Ne plus partager</button></div>{/if}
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
