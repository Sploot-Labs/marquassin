<script lang="ts">
	import { onMount } from 'svelte';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, messages, type Liens } from '#lib/etat/app.svelte.ts';
	import { garderLiens, memeNom, mettreAuCompte } from '#lib/etat/liens.ts';
	import { nouveauJoueur } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Joueur } from '#lib/moteur/types.ts';

	/** Accepter une invitation : dire qui est qui dans sa propre liste. */
	let { demande, fini }: { demande: { code: string } | { id: string }; fini: () => void } = $props();

	interface Invitation {
		de: string;
		cible: string | null;
		joueurs: { id: string; nom: string }[];
		aussi: string[];
		moi: string | null;
	}
	const NOUVEAU = '+';
	const id = $props.id();
	let invitation = $state.raw<Invitation | null>(null);
	let joueurs = $state.raw<Joueur[]>([]);
	/** `de`, `moi`, puis l'identifiant de chaque joueur partagé. */
	let choix = $state<Record<string, string>>({});
	let erreur = $state('');
	let occupe = $state(false);

	const lignes = $derived(
		invitation
			? [
					...(invitation.cible === null
						? []
						: [
								{ cle: 'de', texte: `${invitation.de} est`, nom: invitation.de, passer: false },
								...(invitation.moi ? [] : [{ cle: 'moi', texte: 'Vous êtes', nom: app.compte?.nom ?? '', passer: false }])
							]),
					...invitation.joueurs.map((j) => ({ cle: j.id, texte: `${j.nom} est`, nom: j.nom, passer: true }))
				]
			: []
	);
	const lireListe = async () =>
		(joueurs = (await (await app.depot()).lister('joueur'))
			.filter((j) => j.partage.type !== 'groupe' && !app.liens?.fiches[j.id]?.compte)
			.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));

	onMount(async () => {
		try {
			const [i] = await Promise.all([appeler<Invitation>('POST', '/liens/lire', demande), lireListe()]);
			invitation = i;
			const pris = new Set([i.moi]);
			for (const l of lignes) {
				const j = joueurs.find((x) => !pris.has(x.id) && memeNom(x.nom, l.nom));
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
	{#if i.cible !== null}
		<p>{i.de} vous invite à relier vos comptes. Chacun retrouvera les parties où il a joué, et verra les statistiques de l'autre, même pour les parties jouées sans lui. Les autres joueurs n'y sont jamais nommés.</p>
		{#if i.aussi.length}<p>Vous serez aussi relié à {enumerer(i.aussi)}, qui {i.aussi.length > 1 ? 'suivent' : 'suit'} déjà vos parties.</p>{/if}
	{:else}
		<p>{i.de} partage un joueur avec vous. Vous compterez ses parties ensemble.</p>
	{/if}
	<form class="pile" onsubmit={accepter}>
		<p>Dites qui est qui dans votre liste de joueurs.</p>
		{#each lignes as l (l.cle)}
			<div class="champ">
				<label for="{id}-{l.cle}">{l.texte}</label>
				<select id="{id}-{l.cle}" bind:value={choix[l.cle]}>
					<option value={NOUVEAU}>{l.nom}, à ajouter à ma liste</option>
					{#each joueurs.filter((j) => j.id !== i.moi) as j (j.id)}<option value={j.id}>{j.nom}, déjà dans ma liste</option>{/each}
					{#if l.passer}<option value="">Ne pas l'ajouter</option>{/if}
				</select>
			</div>
		{/each}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
		<div class="rang">
			<button class="btn principal" type="submit" aria-disabled={occupe}>{occupe ? 'Un instant' : 'Accepter'}</button>
			<button class="btn" type="button" onclick={ignorer}>Ignorer</button>
		</div>
	</form>
{:else if erreur}
	<p class="erreur" role="alert">{erreur}</p>
	<div><button class="btn" type="button" onclick={fini}>Voir mes joueurs</button></div>
{:else}
	<p>Lecture de l'invitation…</p>
{/if}
