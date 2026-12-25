<script lang="ts">
	import { onMount } from 'svelte';
	import { app, ecouterDocuments, messages } from '#lib/etat/app.svelte.ts';
	import { apparence, COULEURS, nomPartage, NOMS_SYMBOLES, SYMBOLES } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { statistiques, type LigneJoueur } from '#lib/moteur/stats.ts';
	import type { Joueur } from '#lib/moteur/types.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Icone from '#lib/composants/Icone.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';

	let joueurs = $state.raw<Joueur[] | null>(null);
	let bilans = $state.raw(new Map<string, LigneJoueur>());
	let edition = $state<{ joueur: Joueur | null; nom: string; couleur: string; symbole: string } | null>(null);
	let ouvert = $state(false);
	let erreur = $state('');
	let confirmer = $state(false);

	const charger = async () => {
		const depot = await app.depot();
		const [j, p] = await Promise.all([depot.lister('joueur'), depot.lister('partie')]);
		bilans = new Map(statistiques(p).joueurs.map((x) => [x.id, x]));
		joueurs = j.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	};
	onMount(() => {
		charger().catch(console.error);
		return ecouterDocuments((t) => (t === 'joueur' || t === 'partie') && void charger());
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

<svelte:head><title>Joueurs, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Joueurs</h1>
	{#if joueurs?.length === 0}
		<p>Aucun joueur enregistré. Ajoutez les habitués de votre table, ils seront proposés à chaque partie.</p>
	{/if}
	<ul class="liste">
		{#each joueurs ?? [] as j (j.id)}
			{const b = $derived(bilans.get(j.id))}
			<li>
				<button class="carte" type="button" data-couleur={j.couleur} aria-label="Modifier {j.nom}" aria-describedby="b-{j.id}" onclick={() => ouvrir(j)}>
					<span class="filigrane"><Icone nom={j.symbole} taille={7} /></span>
					<Jeton {...j} grand />
					<strong>{j.nom}</strong>
					<small id="b-{j.id}">
						{#if b?.parties}{b.victoires} victoire{b.victoires > 1 ? 's' : ''} sur {b.parties} partie{b.parties > 1 ? 's' : ''}{:else}Aucune partie terminée{/if}
						{#if j.partage.type === 'groupe'}<br />{nomPartage(j.partage)}{/if}
					</small>
				</button>
			</li>
		{/each}
	</ul>
	<div><button class="btn principal" type="button" onclick={() => ouvrir(null)}><Icone nom="plus" />Ajouter un joueur</button></div>
</div>

<Dialogue titre={edition?.joueur ? `Modifier ${edition.joueur.nom}` : 'Nouveau joueur'} bind:ouvert>
	{#if edition}
		<form class="pile" onsubmit={garder} novalidate>
			<div class="carte apercu" data-couleur={edition.couleur}>
				<span class="filigrane"><Icone nom={edition.symbole} taille={7} /></span>
				<Jeton couleur={edition.couleur} symbole={edition.symbole} grand /><strong>{edition.nom || 'Joueur'}</strong>
			</div>
			<div class="champ">
				<label for="nom">Nom</label>
				<input id="nom" bind:value={edition.nom} maxlength="40" autocomplete="off" aria-invalid={erreur ? 'true' : undefined} aria-describedby={erreur ? 'e-nom' : undefined} />
				{#if erreur}<p class="erreur" id="e-nom" role="alert">{erreur}</p>{/if}
			</div>
			<fieldset>
				<legend><strong>Couleur</strong></legend>
				<div class="choix couleurs">
					{#each COULEURS as c (c)}
						<label class="bascule" data-couleur={c}><input type="radio" name="couleur" value={c} bind:group={edition.couleur} /><span><i></i>{c}</span></label>
					{/each}
				</div>
			</fieldset>
			<fieldset>
				<legend><strong>Symbole</strong></legend>
				<div class="choix symboles" data-couleur={edition.couleur}>
					{#each SYMBOLES as s (s)}
						<label class="bascule"><input type="radio" name="symbole" value={s} aria-label={NOMS_SYMBOLES[s] ?? s} bind:group={edition.symbole} /><span><Icone nom={s} taille={1.6} /></span></label>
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
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr));
	}
	.liste li {
		display: grid;
	}
	/* Une carte à la couleur du joueur, son symbole en grand derrière. */
	.carte {
		position: relative;
		isolation: isolate;
		overflow: hidden;
		display: grid;
		justify-items: start;
		align-content: start;
		gap: 0.15rem;
		width: 100%;
		min-height: 9rem;
		padding: 0.9rem;
		border: 1px solid transparent;
		border-radius: var(--r2);
		background: var(--joueur);
		color: #fff;
		text-align: left;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 13 4 4;
		--jeton-fond: #fff;
		--jeton-encre: var(--joueur);
	}
	.carte strong {
		margin-top: auto;
		padding-top: 1rem;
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
	.filigrane {
		position: absolute;
		right: -1.5rem;
		top: -1.25rem;
		z-index: -1;
		color: rgb(0 0 0 / 0.16);
		rotate: 12deg;
	}
	.apercu {
		min-height: 0;
	}
	.choix {
		display: grid;
		gap: 0.375rem;
		grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
	}
	.symboles {
		grid-template-columns: repeat(auto-fill, minmax(3rem, 1fr));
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
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 50%;
		background: var(--joueur);
	}
	input:checked + span i {
		background: #fff;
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
