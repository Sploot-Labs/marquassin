<script lang="ts">
	import { onMount } from 'svelte';
	import { app, ecouterDocuments, messages } from '#lib/etat/app.svelte.ts';
	import { apparence, COULEURS, nomPartage, NOMS_SYMBOLES, SYMBOLES } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import type { Joueur } from '#lib/moteur/types.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';

	let joueurs = $state.raw<Joueur[] | null>(null);
	let edition = $state<{ joueur: Joueur | null; nom: string; couleur: string; symbole: string } | null>(null);
	let ouvert = $state(false);
	let erreur = $state('');
	let confirmer = $state(false);

	const charger = async () => {
		joueurs = (await (await app.depot()).lister('joueur')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	};
	onMount(() => {
		charger().catch(console.error);
		return ecouterDocuments((t) => t === 'joueur' && void charger());
	});
	function ouvrir(j: Joueur | null) {
		edition = { joueur: j, nom: j?.nom ?? '', ...(j ? { couleur: j.couleur, symbole: j.symbole } : apparence(joueurs ?? [])) };
		erreur = '';
		confirmer = false;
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
		ouvert = false;
	}
	async function supprimer() {
		if (!edition?.joueur) return;
		await (await app.depot()).supprimer('joueur', edition.joueur.id);
		await charger();
		ouvert = false;
		messages.dire(`${edition.joueur.nom} est supprimé. Ses parties passées sont intactes.`);
	}
</script>

<svelte:head><title>Joueurs, Ardoise</title></svelte:head>
<div class="pile">
	<h1>Joueurs</h1>
	{#if joueurs?.length === 0}
		<p>Aucun joueur enregistré. Ajoutez les habitués de votre table, ils seront proposés à chaque partie.</p>
	{/if}
	<ul class="liste">
		{#each joueurs ?? [] as j (j.id)}
			<li>
				<button class="btn" type="button" aria-label="Modifier {j.nom}" onclick={() => ouvrir(j)}>
					<Jeton {...j} grand /><span>{j.nom}{#if j.partage.type === 'groupe'}<small class="discret">{nomPartage(j.partage)}</small>{/if}</span>
				</button>
			</li>
		{/each}
	</ul>
	<div><button class="btn principal" type="button" onclick={() => ouvrir(null)}>Ajouter un joueur</button></div>
</div>

<Dialogue titre={edition?.joueur ? `Modifier ${edition.joueur.nom}` : 'Nouveau joueur'} bind:ouvert>
	{#if edition}
		<form class="pile" onsubmit={garder} novalidate>
			<div class="rang apercu"><Jeton couleur={edition.couleur} symbole={edition.symbole} grand /><strong>{edition.nom || 'Joueur'}</strong></div>
			<div class="champ">
				<label for="nom">Nom</label>
				<input id="nom" bind:value={edition.nom} maxlength="40" autocomplete="off" aria-invalid={erreur ? 'true' : undefined} aria-describedby={erreur ? 'e-nom' : undefined} />
				{#if erreur}<p class="erreur" id="e-nom" role="alert">{erreur}</p>{/if}
			</div>
			<fieldset>
				<legend><strong>Couleur</strong></legend>
				<div class="rang">
					{#each COULEURS as c (c)}
						<label class="bascule"><input type="radio" name="couleur" value={c} bind:group={edition.couleur} /><span><i data-couleur={c}></i>{c}</span></label>
					{/each}
				</div>
			</fieldset>
			<fieldset>
				<legend><strong>Symbole</strong></legend>
				<div class="rang">
					{#each SYMBOLES as s (s)}
						<label class="bascule"><input type="radio" name="symbole" value={s} aria-label={NOMS_SYMBOLES[s] ?? s} bind:group={edition.symbole} /><span><Jeton couleur={edition.couleur} symbole={s} /></span></label>
					{/each}
				</div>
			</fieldset>
			<button class="btn principal" type="submit">Enregistrer</button>
			{#if edition.joueur}
				{#if confirmer}
					<div class="pile serre" role="alert">
						<p>Supprimer {edition.joueur.nom} de la liste ? Ses parties passées gardent son nom.</p>
						<div class="rang">
							<button class="btn" type="button" onclick={() => (confirmer = false)}>Garder</button>
							<button class="btn danger" type="button" onclick={supprimer}>Supprimer définitivement</button>
						</div>
					</div>
				{:else}<button class="btn danger" type="button" onclick={() => (confirmer = true)}>Supprimer ce joueur</button>{/if}
			{/if}
		</form>
	{/if}
</Dialogue>

<style>
	.liste {
		display: grid;
		gap: 0.5rem;
		grid-template-columns: repeat(auto-fill, minmax(min(15rem, 100%), 1fr));
	}
	.liste .btn {
		width: 100%;
		min-height: 4rem;
		justify-content: flex-start;
		text-align: left;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		font-weight: 400;
	}
	.apercu {
		font-size: 1.2rem;
	}
	i {
		width: 1.1rem;
		height: 1.1rem;
		border-radius: 50%;
		background: var(--joueur);
		border: 2px solid #fff;
		box-shadow: 0 0 0 1px #17262b;
	}
	legend {
		padding-bottom: 0.25rem;
	}
</style>
