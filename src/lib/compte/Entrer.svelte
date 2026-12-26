<script lang="ts" module>
	import type { Compte, Groupe } from '#lib/etat/app.svelte.ts';
	export interface Entree {
		compte: Compte;
		groupes: Groupe[];
		secours?: string;
	}
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { garderEtape, lireEtape } from '#lib/etat/entree.ts';
	import ParCode from './ParCode.svelte';

	/**
	 * L'écran d'entrée quand le site envoie des courriels. `connu` : l'appareil se souvient d'un
	 * compte dont la session a expiré, on ne propose donc pas d'en créer un second.
	 */
	let {
		connu,
		entrer,
		existant,
		sansEmail
	}: { connu: boolean; entrer: (d: Entree) => Promise<void>; existant: Snippet; sansEmail: Snippet } = $props();

	let preuve = $state.raw(lireEtape('preuve'));
	let dejaUn = $state(false);
	let nom = $state('');
	let erreur = $state('');
	let occupe = $state(false);
	let entete = $state<HTMLElement>();
	const viser = () => tick().then(() => entete?.focus());

	async function prouvee(r: Entree | { preuve: string }, email: string) {
		if (!('preuve' in r)) return entrer(r);
		preuve = { preuve: r.preuve, email, expireLe: Date.now() + 30 * 60_000 };
		garderEtape('preuve', preuve);
		await viser();
	}
	async function creer(e: SubmitEvent) {
		e.preventDefault();
		if (occupe) return;
		erreur = '';
		if (!nom.trim()) return void (erreur = 'Écrivez votre nom, ou un pseudonyme.');
		occupe = true;
		try {
			const d = await appeler<Entree>('POST', '/entrer/creer', { preuve: preuve!.preuve, nom });
			garderEtape('preuve', null);
			await entrer(d);
		} catch (x) {
			erreur = direErreur(x);
		} finally {
			occupe = false;
		}
	}
	function reprendre() {
		preuve = null;
		dejaUn = false;
		erreur = '';
		garderEtape('preuve', null);
	}
</script>

<section class="papier pile serre" aria-label={connu ? 'Se reconnecter' : 'Entrer'}>
	{#if !preuve}
		<ParCode chemin="/entrer" titre="Entrer avec votre e-mail" aide={connu ? undefined : 'Pour ouvrir votre compte ou en créer un. Pas de mot de passe : vous recevez un code.'} fini={prouvee} />
	{:else if connu || dejaUn}
		<h2 tabindex="-1" bind:this={entete}>{dejaUn ? 'Ouvrez votre compte actuel' : "Cette adresse n'est pas celle de ce compte"}</h2>
		<p>Entrez avec votre clé d'accès ou votre code de secours. {preuve.email} sera ajoutée à ce compte s'il n'a pas encore d'adresse.</p>
		{@render existant()}
		<div><button class="btn" type="button" onclick={dejaUn ? () => ((dejaUn = false), viser()) : reprendre}>{dejaUn ? 'Retour' : 'Essayer une autre adresse'}</button></div>
	{:else}
		<h2 tabindex="-1" bind:this={entete}>Comment vous appelez-vous ?</h2>
		<form class="pile serre" onsubmit={creer} novalidate>
			<div class="champ">
				<label for="nom-neuf">Nom ou pseudonyme</label>
				<input id="nom-neuf" bind:value={nom} maxlength="40" autocomplete="nickname" aria-describedby="nom-neuf-aide" />
				<p class="discret" id="nom-neuf-aide">Visible seulement par les personnes avec qui vous partagez vos parties.</p>
			</div>
			{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
			<div class="rang">
				<button class="btn principal" type="submit" aria-disabled={occupe}>Créer mon compte</button>
				<button class="btn" type="button" onclick={() => ((dejaUn = true), viser())}>J'ai déjà un compte</button>
				<button class="btn" type="button" onclick={reprendre}>Changer d'adresse</button>
			</div>
		</form>
	{/if}
</section>
{#if !preuve}
	<details class="papier">
		<summary>Autres moyens : clé d'accès, code de secours{connu ? '' : ', compte sans e-mail'}</summary>
		<div class="pile">
			{@render existant()}
			{#if !connu}{@render sansEmail()}{/if}
		</div>
	</details>
{/if}

<style>
	summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		cursor: pointer;
	}
</style>
