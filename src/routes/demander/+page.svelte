<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { catalogue, normaliser } from '#lib/jeux/index.ts';

	let jeu = $state('');
	let lien = $state('');
	let decompte = $state('');
	let erreur = $state('');
	let envoi = $state(false);
	let faite = $state.raw<{ lien: string; deja: boolean } | null>(null);
	/** `null` tant que le serveur n'a pas répondu. */
	let ouvert = $state<boolean | null>(null);
	let titreFin = $state<HTMLElement>();

	const present = $derived(jeu.trim() ? catalogue.find((j) => normaliser(j.nom) === normaliser(jeu.trim())) : undefined);

	onMount(async () => {
		jeu = (new URLSearchParams(location.search).get('jeu') ?? '').slice(0, 80);
		ouvert = await appeler<{ ouvert: boolean }>('GET', '/demandes').then((r) => r.ouvert, () => false);
	});

	async function envoyer(e: SubmitEvent) {
		e.preventDefault();
		if (envoi) return;
		envoi = true;
		erreur = '';
		try {
			faite = await appeler('POST', '/demandes', { jeu, lien, decompte });
			requestAnimationFrame(() => titreFin?.focus());
		} catch (x) {
			erreur = direErreur(x);
		} finally {
			envoi = false;
		}
	}
</script>

<svelte:head><title>Demander un jeu, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Demander un jeu</h1>
	{#if faite}
		<div class="papier pile">
			<h2 tabindex="-1" bind:this={titreFin}>{faite.deja ? 'Ce jeu est déjà demandé' : 'Votre demande est partie'}</h2>
			<p>{faite.deja ? 'Quelqu\'un l\'a demandé avant vous.' : 'Merci. Nous cherchons le livret, puis nous préparons la feuille.'} Gardez le lien pour suivre la suite.</p>
			<div class="rang">
				<a class="btn principal" href={faite.lien} rel="noreferrer">Suivre la demande</a>
				<a class="btn" href={resolve('/nouvelle?jeu=feuille-libre')}>Jouer avec la feuille libre</a>
			</div>
		</div>
	{:else if ouvert === false}
		<p>Ici, les demandes passent par GitHub. Il faut y avoir un compte, et être connecté à internet.</p>
		<div class="rang">
			<a class="btn principal" href="https://github.com/Sploot-Labs/marquassin/issues/new?template=nouveau_jeu.yml" rel="noreferrer">Demander sur GitHub</a>
			<a class="btn" href={resolve('/feuilles/creer')}>Créer la feuille soi-même</a>
		</div>
	{:else}
		<p>Un jeu manque ? Dites-nous lequel et comment il se compte. Pas besoin de compte.</p>
		<form class="papier pile" onsubmit={envoyer}>
			<div class="champ">
				<label for="jeu">Jeu et édition</label>
				<input id="jeu" required maxlength="80" autocomplete="off" aria-describedby="aide-jeu" bind:value={jeu} />
				<p id="aide-jeu" class="discret">Par exemple : Wingspan, édition française.</p>
				<div role="status">
					{#if present}<p>Ce jeu est déjà là : <a href={resolve(`/nouvelle?jeu=${present.id}`)}>jouer à {present.nom}</a>.</p>{/if}
				</div>
			</div>
			<div class="champ">
				<label for="lien">Lien vers le livret (facultatif)</label>
				<input id="lien" type="url" maxlength="500" pattern="https://.*" placeholder="https://" aria-describedby="aide-lien" bind:value={lien} />
				<p id="aide-lien" class="discret">De préférence sur le site de l'éditeur. La feuille arrive plus vite.</p>
			</div>
			<div class="champ">
				<label for="decompte">Comment les points se comptent</label>
				<textarea id="decompte" required rows="6" maxlength="3000" aria-describedby="aide-decompte" bind:value={decompte}></textarea>
				<p id="aide-decompte" class="discret">Avec vos mots, et si possible une vraie fin de partie : ce que chacun avait, et son total.</p>
			</div>
			<p>Votre demande sera publique, sans votre nom. N'y écrivez rien de personnel.</p>
			{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
			<div><button class="btn principal" type="submit" aria-disabled={envoi}>{envoi ? 'Envoi en cours' : 'Envoyer la demande'}</button></div>
		</form>
	{/if}
</div>

<style>
	form,
	.papier {
		max-width: 46rem;
	}
	textarea {
		resize: vertical;
	}
</style>
