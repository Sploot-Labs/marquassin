<script lang="ts">
	import { resolve } from '$app/paths';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, messages, type Liens } from '#lib/etat/app.svelte.ts';
	import { garderLiens, memeNom, mettreAuCompte } from '#lib/etat/liens.ts';
	import { copier, nouveauJoueur } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Joueur } from '#lib/moteur/types.ts';

	/** Sur la fiche d'un joueur : le relier à son compte, ou le partager avec un proche. */
	let { joueur, joueurs }: { joueur: Joueur; joueurs: Joueur[] } = $props();

	const id = $props.id();
	const NOUVEAU = '+';
	let ouvert = $state(false);
	let arret = $state(false);
	let partages = $state<string[]>([]);
	let identifiant = $state('');
	let lien = $state('');
	let erreur = $state('');
	let occupe = $state(false);
	let demande = $state(false);

	const liens = $derived(app.liens);
	const fiche = $derived(liens?.fiches[joueur.id]);
	const proche = $derived(fiche?.compte ? liens?.proches.find((p) => p.id === fiche.compte) : undefined);
	const autres = $derived(joueurs.filter((j) => j.id !== joueur.id && j.partage.type !== 'groupe'));
	/** Sans compte, donc partageables. */
	const libres = $derived(autres.filter((j) => j.id !== liens?.moi && !liens?.fiches[j.id]?.compte));
	const aQui = $derived((liens?.proches ?? []).filter((p) => !fiche?.avec.includes(p.nom)));
	// svelte-ignore state_referenced_locally
	let moi = $state(autres.find((j) => memeNom(j.nom, app.compte?.nom ?? ''))?.id ?? NOUVEAU);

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
		});
	};
	const inviter = () =>
		tenter(async () => {
			/* Le code voyage après le # : il n'atteint jamais les journaux du serveur. */
			lien = `${location.origin}${resolve('/relier')}#code=${(await envoyer({})).code}`;
			if (navigator.share) await navigator.share({ title: 'Invitation Marquassin', url: lien }).catch(() => {});
		});
	const partager = (avec: { id: string; nom: string }) =>
		tenter(async () => {
			await mettreAuCompte([joueur]);
			await appeler('POST', '/liens/partager', { joueur: joueur.id, avec: avec.id });
			messages.dire(`${avec.nom} doit maintenant accepter, depuis sa page Joueurs.`);
		});
	const arreter = () =>
		tenter(async () => {
			await garderLiens(await appeler<Liens>('DELETE', `/liens/joueurs/${joueur.id}`));
			arret = false;
			messages.dire('Le partage est arrêté.');
		});
</script>

<section class="pile serre" aria-labelledby="{id}-t">
	<h3 id="{id}-t">Partage</h3>
	{#if !app.compte}
		<p>Avec un compte, vous pouvez relier {joueur.nom} et suivre vos parties à plusieurs.</p>
		<div><a class="btn" href={resolve('/compte')}>Ouvrir un compte</a></div>
	{:else if joueur.partage.type === 'groupe'}
		<p>Ce joueur appartient à un groupe, il est déjà commun à ses membres.</p>
	{:else if liens?.moi === joueur.id}
		<p>C'est vous. Votre identifiant : <strong>{liens.identifiant}</strong></p>
	{:else}
		{#if fiche?.compte}
			<p>Relié au compte de {proche?.nom ?? 'cette personne'}. Vos parties communes arrivent chez vous deux.</p>
		{:else}
			{#if fiche?.avec.length}<p>Partagé avec {enumerer(fiche.avec)}.</p>{/if}
			{#if aQui.length}
				<div class="rang">{#each aQui as p (p.id)}<button class="btn" type="button" disabled={occupe} onclick={() => partager(p)}>Partager avec {p.nom}</button>{/each}</div>
			{/if}
			{#if !ouvert}
				<div><button class="btn" type="button" onclick={() => (ouvert = true)}>Relier à son compte</button></div>
			{:else if demande}
				<p role="status">Si cet identifiant existe, la demande est partie. {joueur.nom} la trouvera en haut de sa page Joueurs.</p>
			{:else}
				<p>{joueur.nom} retrouvera sur son compte les parties que vous avez jouées ensemble, et chacun verra les statistiques de l'autre.</p>
				{#if !liens?.moi}
					<div class="champ">
						<label for="{id}-moi">Et vous, qui êtes-vous dans cette liste ?</label>
						<select id="{id}-moi" bind:value={moi}>
							{#each autres.filter((j) => !liens?.fiches[j.id]?.compte) as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
							<option value={NOUVEAU}>Aucun, m'ajouter</option>
						</select>
					</div>
				{/if}
				{#if libres.some((j) => j.id !== moi)}
					<fieldset>
						<legend>Partager aussi ces joueurs, qui n'ont pas besoin de compte</legend>
						{#each libres.filter((j) => j.id !== moi) as j (j.id)}
							<label class="coche"><input type="checkbox" value={j.id} bind:group={partages} /><span>{j.nom}</span></label>
						{/each}
					</fieldset>
				{/if}
				<form class="pile serre" onsubmit={demander}>
					<div class="champ">
						<label for="{id}-qui">Son identifiant</label>
						<input id="{id}-qui" bind:value={identifiant} maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" aria-describedby="{id}-aide" />
						<p class="discret" id="{id}-aide">Par exemple Léa#2075. Il est affiché sur sa page Joueurs.</p>
					</div>
					<div class="rang">
						<button class="btn principal" type="submit" aria-disabled={occupe}>Envoyer la demande</button>
						<button class="btn" type="button" disabled={occupe} onclick={inviter}>Envoyer plutôt un lien</button>
					</div>
				</form>
				{#if lien}
					<div class="pile serre" role="status">
						<p class="lien">{lien}</p>
						<p class="discret">Valable 7 jours, pour une seule personne.</p>
						<div><button class="btn" type="button" onclick={() => copier(lien, 'Lien copié.', 'Copie refusée. Recopiez le lien à la main.')}>Copier le lien</button></div>
					</div>
				{/if}
			{/if}
		{/if}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
		{#if fiche}
			{#if arret}
				<div class="pile serre" role="alert">
					<p>Les nouvelles parties et les statistiques ne passeront plus{fiche.compte ? ', même celles des joueurs que vous partagez ensemble' : ''}. Chacun garde les feuilles déjà reçues.</p>
					<div class="rang">
						<button class="btn" type="button" onclick={() => (arret = false)}>Continuer le partage</button>
						<button class="btn danger" type="button" disabled={occupe} onclick={arreter}>Arrêter</button>
					</div>
				</div>
			{:else}<div><button class="btn" type="button" onclick={() => (arret = true)}>Ne plus partager</button></div>{/if}
		{/if}
	{/if}
</section>

<style>
	.lien {
		overflow-wrap: anywhere;
		user-select: all;
	}
</style>
