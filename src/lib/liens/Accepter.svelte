<script lang="ts">
	import { onMount } from 'svelte';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, messages, type Liens } from '#lib/etat/app.svelte.ts';
	import { garderLiens, memeNom, mettreAuCompte } from '#lib/etat/liens.ts';
	import { nouveauJoueur } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Joueur } from '#lib/moteur/types.ts';
	import Jeton from '#lib/composants/Jeton.svelte';

	/** Accepter une invitation en un bouton. Les prénoms identiques sont associés, « corriger » montre le détail. */
	let { demande, fini }: { demande: { code: string } | { id: string }; fini: () => void } = $props();

	interface Invitation {
		de: string;
		cible: string | null;
		joueurs: { id: string; nom: string; couleur: string; symbole: string }[];
		aussi: string[];
		/** Celui qui invite, puis moi, tels que l'autre les voit. */
		visages: ({ couleur: string; symbole: string } | null)[];
		moi: string | null;
	}
	const NOUVEAU = '+';
	const id = $props.id();
	let invitation = $state.raw<Invitation | null>(null);
	let joueurs = $state.raw<Joueur[]>([]);
	/** `de`, `moi`, puis l'identifiant de chaque joueur partagé. */
	let choix = $state<Record<string, string>>({});
	let corriger = $state(false);
	let erreur = $state('');
	let occupe = $state(false);

	const lignes = $derived(
		invitation
			? [
					...(invitation.cible === null
						? []
						: [
								{ cle: 'de', texte: `${invitation.de} est`, nom: invitation.de, aussi: '', passer: false },
								...(invitation.moi ? [] : [{ cle: 'moi', texte: 'Vous êtes', nom: app.compte?.nom ?? '', aussi: invitation.cible, passer: false }])
							]),
					...invitation.joueurs.map((j) => ({ cle: j.id, texte: `${j.nom} est`, nom: j.nom, aussi: '', passer: true }))
				]
			: []
	);
	const suivis = $derived((invitation?.joueurs ?? []).filter((j) => choix[j.id]).map((j) => j.nom));
	const ajoutes = $derived(lignes.filter((l) => choix[l.cle] === NOUVEAU).map((l) => l.nom));
	const lireListe = async () =>
		(joueurs = (await (await app.depot()).lister('joueur'))
			.filter((j) => !app.liens?.alias[j.id] && !app.liens?.fiches[j.id]?.compte)
			.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));

	onMount(async () => {
		try {
			const [i] = await Promise.all([appeler<Invitation>('POST', '/liens/lire', demande), lireListe()]);
			invitation = i;
			const pris = new Set([i.moi]);
			for (const l of lignes) {
				const j = joueurs.find((x) => !pris.has(x.id) && (memeNom(x.nom, l.nom) || memeNom(x.nom, l.aussi)));
				choix[l.cle] = j?.id ?? NOUVEAU;
				if (j) pris.add(j.id);
			}
		} catch (e) {
			erreur = direErreur(e);
		}
	});
	async function accepter(e: SubmitEvent) {
		e.preventDefault();
		if (occupe) return;
		occupe = true;
		erreur = '';
		try {
			const choisis = Object.values(choix).filter((x) => x && x !== NOUVEAU);
			if (new Set(choisis).size < choisis.length) throw new Error('Choisissez un joueur différent pour chaque personne.');
			const depot = await app.depot();
			for (const l of lignes)
				if (choix[l.cle] === NOUVEAU) {
					const j = nouveauJoueur(l.nom.slice(0, 40), joueurs, nouvelId(), { type: 'compte', id: app.compte!.id });
					await depot.enregistrer('joueur', j);
					joueurs = [...joueurs, j];
					choix[l.cle] = j.id;
				}
			await mettreAuCompte(joueurs.filter((j) => Object.values(choix).includes(j.id)));
			const { de, moi, ...autres } = choix;
			await garderLiens(await appeler<Liens>('POST', '/liens/accepter', { ...demande, de, moi, joueurs: autres }));
			messages.dire(invitation!.cible === null ? 'Joueur partagé.' : `Vous êtes relié à ${invitation!.de}.`);
			fini();
		} catch (x) {
			erreur = direErreur(x);
		} finally {
			occupe = false;
		}
	}
	async function ignorer() {
		if ('id' in demande)
			try {
				await garderLiens(await appeler<Liens>('POST', '/liens/ignorer', demande));
			} catch (x) {
				erreur = direErreur(x);
				return;
			}
		fini();
	}
</script>

{#if invitation}
	{const i = $derived(invitation)}
	<form class="pile" onsubmit={accepter}>
		<div class="tete">
			<div class="duo">
				{#if i.cible === null}
					{#each i.joueurs as j (j.id)}<Jeton {...j} grand />{/each}
				{:else}
					{#each i.visages ?? [] as v, n (n)}{#if v}<Jeton couleur={v.couleur} symbole={v.symbole} grand />{/if}{/each}
				{/if}
			</div>
			<h2>{i.cible === null ? `${i.de} partage un joueur avec vous` : `${i.de} vous invite`}</h2>
			{#if !corriger}
				<p>
					{#if i.cible !== null}Vous êtes <strong>{i.cible}</strong>.{/if}
					{#if suivis.length}{' '}Vous suivrez <strong>{enumerer(suivis)}</strong> ensemble.{/if}
				</p>
				{#if ajoutes.length}<p class="discret">{ajoutes.length > 1 ? 'Nouveaux dans votre liste' : 'Nouveau dans votre liste'} : {enumerer(ajoutes)}.</p>{/if}
			{/if}
		</div>
		{#if corriger}
			{#each lignes as l (l.cle)}
				<div class="champ">
					<label for="{id}-{l.cle}">{l.texte}</label>
					<select id="{id}-{l.cle}" bind:value={choix[l.cle]}>
						<option value={NOUVEAU}>{l.nom}, à ajouter à ma liste</option>
						{#each joueurs.filter((j) => j.id !== i.moi) as j (j.id)}<option value={j.id}>{j.nom}, déjà dans ma liste</option>{/each}
						{#if l.passer}<option value="">Ne pas suivre</option>{/if}
					</select>
				</div>
			{/each}
		{/if}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
		<button class="btn principal" type="submit" aria-disabled={occupe}>{occupe ? 'Un instant' : "C'est bon"}</button>
		<div class="rang suite">
			{#if !corriger}<button class="btn" type="button" onclick={() => (corriger = true)}>Ce n'est pas ça, corriger</button>{/if}
			<button class="btn" type="button" onclick={ignorer}>Ignorer</button>
		</div>
		{#if i.cible !== null}
			<p class="discret">Chacun retrouvera les parties où il a joué, et verra les statistiques de l'autre, même pour les parties jouées sans lui. Les autres joueurs n'y sont jamais nommés.</p>
			{#if i.aussi.length}<p class="discret">Vous serez aussi relié à {enumerer(i.aussi)}, qui {i.aussi.length > 1 ? 'suivent' : 'suit'} déjà vos parties.</p>{/if}
		{:else}<p class="discret">Vous compterez ses parties ensemble. Il ou elle n'a pas besoin de compte.</p>{/if}
	</form>
{:else if erreur}
	<p class="erreur" role="alert">{erreur}</p>
	<div><button class="btn" type="button" onclick={fini}>Voir mes joueurs</button></div>
{:else}
	<p>Lecture de l'invitation…</p>
{/if}

<style>
	.tete {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.duo {
		display: flex;
	}
	.duo :global(.jeton) {
		font-size: 2.75rem;
	}
	.duo :global(.jeton + .jeton) {
		margin-left: -0.35em;
		box-shadow: 0 0 0 4px var(--papier);
	}
	.suite {
		justify-content: center;
	}
</style>
