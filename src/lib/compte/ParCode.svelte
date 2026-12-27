<script lang="ts" generics="T">
	import { tick } from 'svelte';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { garderEtape, lireEtape } from '#lib/etat/entree.ts';

	/** Prouver une adresse e-mail : l'écrire, puis recopier le code reçu. */
	let {
		chemin,
		titre,
		aide,
		fini
	}: { chemin: '/entrer' | '/acces/email'; titre: string; aide?: string; fini: (reponse: T, email: string) => Promise<void> } = $props();

	const id = $props.id();
	// svelte-ignore state_referenced_locally
	let etape = $state.raw(lireEtape(chemin));
	let email = $state('');
	let code = $state('');
	let erreur = $state('');
	let occupe = $state(false);
	let maintenant = $state(Date.now());
	let entete = $state<HTMLElement>();
	const attente = $derived(etape ? Math.max(0, Math.ceil((etape.envoyeLe + 60_000 - maintenant) / 1000)) : 0);

	$effect(() => {
		if (!etape) return;
		maintenant = Date.now();
		const x = setInterval(() => (maintenant = Date.now()), 1000);
		return () => clearInterval(x);
	});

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
	const envoyer = (e: SubmitEvent | null, a: string) => {
		e?.preventDefault();
		return tenter(async () => {
			const r = await appeler<{ demande: string; email: string }>('POST', chemin, { email: a, demande: etape?.demande });
			const premier = !etape;
			etape = { ...r, envoyeLe: Date.now(), expireLe: Date.now() + 10 * 60_000 };
			garderEtape(chemin, etape);
			code = '';
			if (premier) {
				await tick();
				entete?.focus();
			}
		});
	};
	const verifier = (e: SubmitEvent) => {
		e.preventDefault();
		return tenter(async () => {
			const r = await appeler<T>('POST', `${chemin}/verifier`, { demande: etape!.demande, code });
			garderEtape(chemin, null);
			await fini(r, etape!.email);
		});
	};
	async function corriger() {
		email = etape!.email;
		etape = null;
		erreur = '';
		garderEtape(chemin, null);
		await tick();
		entete?.focus();
	}
</script>

{#if etape}
	<h2 tabindex="-1" bind:this={entete}>Recopiez le code reçu</h2>
	<p>Nous avons envoyé un code à <strong class="adresse">{etape.email}</strong>. Il est valable 10 minutes. Le courriel peut prendre une minute, regardez aussi dans les indésirables.</p>
	<form class="pile serre" onsubmit={verifier} novalidate>
		<div class="champ">
			<label for="{id}-code">Code à 6 chiffres</label>
			<input id="{id}-code" class="chiffres" bind:value={code} inputmode="numeric" autocomplete="one-time-code" aria-invalid={erreur ? 'true' : undefined} aria-describedby={erreur ? `${id}-e` : undefined} />
		</div>
		{#if erreur}<p class="erreur" id="{id}-e" role="alert">{erreur}</p>{/if}
		<div class="rang">
			<button class="btn principal" type="submit" aria-disabled={occupe}>Continuer</button>
			<button class="btn" type="button" disabled={attente > 0 || occupe} onclick={() => envoyer(null, etape!.email)}>Renvoyer un code{attente ? ` (${attente} s)` : ''}</button>
			<button class="btn" type="button" onclick={corriger}>Corriger l'adresse</button>
		</div>
	</form>
{:else}
	<h2 tabindex="-1" bind:this={entete}>{titre}</h2>
	{#if aide}<p>{aide}</p>{/if}
	<form class="pile serre" onsubmit={(e) => envoyer(e, email)} novalidate>
		<div class="champ">
			<label for="{id}-email">Adresse e-mail</label>
			<input id="{id}-email" type="email" bind:value={email} autocomplete="email" maxlength="254" aria-invalid={erreur ? 'true' : undefined} aria-describedby={erreur ? `${id}-e` : undefined} />
		</div>
		{#if erreur}<p class="erreur" id="{id}-e" role="alert">{erreur}</p>{/if}
		<div><button class="btn principal" type="submit" aria-disabled={occupe}>{occupe ? 'Envoi en cours' : 'Recevoir un code'}</button></div>
	</form>
{/if}

<style>
	.adresse {
		overflow-wrap: anywhere;
	}
</style>
