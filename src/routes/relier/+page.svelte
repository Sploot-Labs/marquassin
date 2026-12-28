<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import AcceptLink from '#lib/domains/players/components/AcceptLink.svelte';

	let code = $state('');
	let ready = $state(false);
	onMount(async () => {
		/* Kept while an account is created. */
		const receivedCode = /^#code=([\w-]{4,40})$/.exec(location.hash)?.[1];
		if (receivedCode) localSetting('invitation', receivedCode);
		code = receivedCode ?? localSetting('invitation') ?? '';
		await app.store().catch(() => {});
		ready = true;
	});
	function done() {
		localSetting('invitation', '');
		void goto(resolve('/joueurs'), { replaceState: true });
	}
</script>

<svelte:head><title>Invitation, Marquassin</title></svelte:head>
<div class="pile">
	<h1>Invitation</h1>
	{#if ready}
		{#if !code}
			<p>Ouvrez le lien que vous avez reçu, il contient l'invitation.</p>
			<div><a class="btn principal" href={resolve('/joueurs')}>Voir mes joueurs</a></div>
		{:else if !app.account}
			<p>Un proche veut relier son compte au vôtre, pour que chacun retrouve les parties jouées ensemble.</p>
			<p>Il suffit d'une adresse e-mail. Vous reviendrez ensuite à cette invitation.</p>
			<div><a class="btn principal" href={resolve('/compte')}>Ouvrir un compte</a></div>
		{:else}
			<section class="papier pile" aria-label="Accepter l'invitation"><AcceptLink invite={{ code }} onDone={done} /></section>
		{/if}
	{/if}
</div>

<style>
	.papier {
		max-width: 36rem;
	}
</style>
