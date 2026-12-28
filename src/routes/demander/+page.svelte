<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { normalize } from '#lib/domains/games/model/search.ts';
	import { catalogue } from '#lib/jeux/catalogue.ts';
	import { callApi, errorText } from '#lib/shared/api.ts';

	let game = $state('');
	let link = $state('');
	let scoringNotes = $state('');
	let error = $state('');
	let sending = $state(false);
	let sent = $state.raw<{ lien: string; deja: boolean } | null>(null);
	/** `null` while the server has not answered. */
	let isOpen = $state<boolean | null>(null);
	let endTitle = $state<HTMLElement>();

	const existing = $derived(game.trim() ? catalogue.find((j) => normalize(j.nom) === normalize(game.trim())) : undefined);

	onMount(async () => {
		game = (new URLSearchParams(location.search).get('jeu') ?? '').slice(0, 80);
		isOpen = await callApi<{ ouvert: boolean }>('GET', '/demandes').then((r) => r.ouvert, () => false);
	});

	async function send(e: SubmitEvent) {
		e.preventDefault();
		if (sending) return;
		sending = true;
		error = '';
		try {
			sent = await callApi('POST', '/demandes', { jeu: game, lien: link, decompte: scoringNotes });
			requestAnimationFrame(() => endTitle?.focus());
		} catch (x) {
			error = errorText(x);
		} finally {
			sending = false;
		}
	}
</script>

<svelte:head><title>Demander un jeu, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Demander un jeu</h1>
	{#if sent}
		<div class="papier pile">
			<h2 tabindex="-1" bind:this={endTitle}>{sent.deja ? 'Ce jeu est déjà demandé' : 'Votre demande est partie'}</h2>
			<p>{sent.deja ? 'Quelqu\'un l\'a demandé avant vous.' : 'Merci. Nous cherchons le livret, puis nous préparons la feuille.'} Gardez le lien pour suivre la suite.</p>
			<div class="rang">
				<a class="btn principal" href={sent.lien} rel="noreferrer">Suivre la demande</a>
				<a class="btn" href={resolve('/nouvelle?jeu=feuille-libre')}>Jouer avec la feuille libre</a>
			</div>
		</div>
	{:else if isOpen === false}
		<p>Ici, les demandes passent par GitHub. Il faut y avoir un compte, et être connecté à internet.</p>
		<div class="rang">
			<a class="btn principal" href="https://github.com/Sploot-Labs/marquassin/issues/new?template=nouveau_jeu.yml" rel="noreferrer">Demander sur GitHub</a>
			<a class="btn" href={resolve('/feuilles/creer')}>Créer la feuille soi-même</a>
		</div>
	{:else}
		<p>Un jeu manque ? Dites-nous lequel et comment il se compte. Pas besoin de compte.</p>
		<form class="papier pile" onsubmit={send}>
			<div class="champ">
				<label for="jeu">Jeu et édition</label>
				<input id="jeu" required maxlength="80" autocomplete="off" aria-describedby="aide-jeu" bind:value={game} />
				<p id="aide-jeu" class="discret">Par exemple : Wingspan, édition française.</p>
				<div role="status">
					{#if existing}<p>Ce jeu est déjà là : <a href={resolve(`/nouvelle?jeu=${existing.id}`)}>jouer à {existing.nom}</a>.</p>{/if}
				</div>
			</div>
			<div class="champ">
				<label for="lien">Lien vers le livret (facultatif)</label>
				<input id="lien" type="url" maxlength="500" pattern="https://.*" placeholder="https://" aria-describedby="aide-lien" bind:value={link} />
				<p id="aide-lien" class="discret">De préférence sur le site de l'éditeur. La feuille arrive plus vite.</p>
			</div>
			<div class="champ">
				<label for="decompte">Comment les points se comptent</label>
				<textarea id="decompte" required rows="6" maxlength="3000" aria-describedby="aide-decompte" bind:value={scoringNotes}></textarea>
				<p id="aide-decompte" class="discret">Avec vos mots, et si possible une vraie fin de partie : ce que chacun avait, et son total.</p>
			</div>
			<p>Votre demande sera publique, sans votre nom. N'y écrivez rien de personnel.</p>
			{#if error}<p class="erreur" role="alert">{error}</p>{/if}
			<div><button class="btn principal" type="submit" aria-disabled={sending}>{sending ? 'Envoi en cours' : 'Envoyer la demande'}</button></div>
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
