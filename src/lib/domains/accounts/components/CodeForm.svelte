<script lang="ts" generics="T">
	import { tick } from 'svelte';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { readStep, saveStep } from '../services/entry-step.ts';

	/** Prove an e-mail address: write it, then copy the code received. */
	let {
		path,
		title,
		help,
		onDone
	}: { path: '/entrer' | '/acces/email'; title: string; help?: string; onDone: (response: T, email: string) => Promise<void> } = $props();

	const id = $props.id();
	// svelte-ignore state_referenced_locally
	let step = $state.raw(readStep(path));
	let email = $state('');
	let code = $state('');
	let error = $state('');
	let busy = $state(false);
	let now = $state(Date.now());
	let heading = $state<HTMLElement>();
	const waiting = $derived(step ? Math.max(0, Math.ceil((step.envoyeLe + 60_000 - now) / 1000)) : 0);

	$effect(() => {
		if (!step) return;
		now = Date.now();
		const x = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(x);
	});

	async function attempt(f: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await f();
		} catch (e) {
			error = errorText(e);
		} finally {
			busy = false;
		}
	}
	const sendCode = (e: SubmitEvent | null, a: string) => {
		e?.preventDefault();
		return attempt(async () => {
			const r = await callApi<{ demande: string; email: string }>('POST', path, { email: a, demande: step?.demande });
			const firstSend = !step;
			step = { ...r, envoyeLe: Date.now(), expireLe: Date.now() + 10 * 60_000 };
			saveStep(path, step);
			code = '';
			if (firstSend) {
				await tick();
				heading?.focus();
			}
		});
	};
	const checkCode = (e: SubmitEvent) => {
		e.preventDefault();
		return attempt(async () => {
			const r = await callApi<T>('POST', `${path}/verifier`, { demande: step!.demande, code });
			saveStep(path, null);
			await onDone(r, step!.email);
		});
	};
	async function changeEmail() {
		email = step!.email;
		step = null;
		error = '';
		saveStep(path, null);
		await tick();
		heading?.focus();
	}
</script>

{#if step}
	<h2 tabindex="-1" bind:this={heading}>Recopiez le code reçu</h2>
	<p>Nous avons envoyé un code à <strong class="adresse">{step.email}</strong>. Il est valable 10 minutes. Le courriel peut prendre une minute, regardez aussi dans les indésirables.</p>
	<form class="pile serre" onsubmit={checkCode} novalidate>
		<div class="champ">
			<label for="{id}-code">Code à 6 chiffres</label>
			<input id="{id}-code" class="chiffres" bind:value={code} inputmode="numeric" autocomplete="one-time-code" aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-e` : undefined} />
		</div>
		{#if error}<p class="erreur" id="{id}-e" role="alert">{error}</p>{/if}
		<div class="rang">
			<button class="btn principal" type="submit" aria-disabled={busy}>Continuer</button>
			<button class="btn" type="button" disabled={waiting > 0 || busy} onclick={() => sendCode(null, step!.email)}>Renvoyer un code{waiting ? ` (${waiting} s)` : ''}</button>
			<button class="btn" type="button" onclick={changeEmail}>Corriger l'adresse</button>
		</div>
	</form>
{:else}
	<h2 tabindex="-1" bind:this={heading}>{title}</h2>
	{#if help}<p>{help}</p>{/if}
	<form class="pile serre" onsubmit={(e) => sendCode(e, email)} novalidate>
		<div class="champ">
			<label for="{id}-email">Adresse e-mail</label>
			<input id="{id}-email" type="email" bind:value={email} autocomplete="email" maxlength="254" aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-e` : undefined} />
		</div>
		{#if error}<p class="erreur" id="{id}-e" role="alert">{error}</p>{/if}
		<div><button class="btn principal" type="submit" aria-disabled={busy}>{busy ? 'Envoi en cours' : 'Recevoir un code'}</button></div>
	</form>
{/if}

<style>
	.adresse {
		overflow-wrap: anywhere;
	}
</style>
