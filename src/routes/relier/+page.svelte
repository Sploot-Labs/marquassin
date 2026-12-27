<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { app, local } from '#lib/etat/app.svelte.ts';
	import Accepter from '#lib/liens/Accepter.svelte';

	let code = $state('');
	let pret = $state(false);
	onMount(async () => {
		/* Gardée le temps de créer un compte. */
		const recu = /^#code=([\w-]{4,40})$/.exec(location.hash)?.[1];
		if (recu) local('invitation', recu);
		code = recu ?? local('invitation') ?? '';
		await app.depot().catch(() => {});
		pret = true;
	});
	function fini() {
		local('invitation', '');
		void goto(resolve('/joueurs'), { replaceState: true });
	}
</script>

<svelte:head><title>Invitation, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Invitation</h1>
	{#if pret}
		{#if !code}
			<p>Ouvrez le lien que vous avez reçu, il contient l'invitation.</p>
			<div><a class="btn principal" href={resolve('/joueurs')}>Voir mes joueurs</a></div>
		{:else if !app.compte}
			<p>Un proche veut relier son compte au vôtre, pour que chacun retrouve les parties jouées ensemble.</p>
			<p>Il suffit d'une adresse e-mail. Vous reviendrez ensuite à cette invitation.</p>
			<div><a class="btn principal" href={resolve('/compte')}>Ouvrir un compte</a></div>
		{:else}
			<section class="papier pile" aria-label="Accepter l'invitation"><Accepter demande={{ code }} {fini} /></section>
		{/if}
	{/if}
</div>

<style>
	.papier {
		max-width: 36rem;
	}
</style>
