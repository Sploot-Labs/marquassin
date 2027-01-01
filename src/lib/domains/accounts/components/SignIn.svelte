<script lang="ts" module>
	import type { Group } from '#lib/domains/groups/model/group.ts';
	import type { Account } from '../model/account.ts';
	export interface SignInResult {
		account: Account;
		groups: Group[];
		recoveryCode?: string;
	}
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { readStep, saveStep } from '../services/entry-step.ts';
	import CodeForm from './CodeForm.svelte';

	/**
	 * The sign-in screen when the site sends e-mails. `known`: the device remembers an account
	 * whose session has expired, so it does not offer to create a second one.
	 */
	let {
		known,
		onSignIn,
		existing,
		withoutEmail
	}: { known: boolean; onSignIn: (d: SignInResult) => Promise<void>; existing: Snippet; withoutEmail: Snippet } = $props();

	let proof = $state.raw(readStep('proof'));
	let hasAccount = $state(false);
	let name = $state('');
	let error = $state('');
	let busy = $state(false);
	let heading = $state<HTMLElement>();
	const focusHeading = () => tick().then(() => heading?.focus());

	async function onProven(r: SignInResult | { proof: string }, email: string) {
		if (!('proof' in r)) return onSignIn(r);
		proof = { proof: r.proof, email, expiresAt: Date.now() + 30 * 60_000 };
		saveStep('proof', proof);
		await focusHeading();
	}
	async function createAccount(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		error = '';
		if (!name.trim()) return void (error = 'Écrivez votre nom, ou un pseudonyme.');
		busy = true;
		try {
			const d = await callApi<SignInResult>('POST', '/email-sign-in/create', { proof: proof!.proof, name });
			saveStep('proof', null);
			await onSignIn(d);
		} catch (x) {
			error = errorText(x);
		} finally {
			busy = false;
		}
	}
	function resume() {
		proof = null;
		hasAccount = false;
		error = '';
		saveStep('proof', null);
	}
</script>

<section class="paper stack tight" aria-label={known ? 'Se reconnecter' : 'Entrer'}>
	{#if !proof}
		<CodeForm path="/email-sign-in" title="Entrer avec votre e-mail" help={known ? undefined : 'Pour ouvrir votre compte ou en créer un. Pas de mot de passe : vous recevez un code.'} onDone={onProven} />
	{:else if known || hasAccount}
		<h2 tabindex="-1" bind:this={heading}>{hasAccount ? 'Ouvrez votre compte actuel' : "Cette adresse n'est pas celle de ce compte"}</h2>
		<p>Entrez avec votre clé d'accès ou votre code de secours. {proof.email} sera ajoutée à ce compte s'il n'a pas encore d'adresse.</p>
		{@render existing()}
		<div><button class="btn" type="button" onclick={hasAccount ? () => ((hasAccount = false), focusHeading()) : resume}>{hasAccount ? 'Retour' : 'Essayer une autre adresse'}</button></div>
	{:else}
		<h2 tabindex="-1" bind:this={heading}>Comment vous appelez-vous ?</h2>
		<form class="stack tight" onsubmit={createAccount} novalidate>
			<div class="field">
				<label for="nom-neuf">Nom ou pseudonyme</label>
				<input id="nom-neuf" bind:value={name} maxlength="40" autocomplete="nickname" aria-describedby="nom-neuf-aide" />
				<p class="quiet" id="nom-neuf-aide">Visible seulement par les personnes avec qui vous partagez vos parties.</p>
			</div>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<div class="line">
				<button class="btn primary" type="submit" aria-disabled={busy}>Créer mon compte</button>
				<button class="btn" type="button" onclick={() => ((hasAccount = true), focusHeading())}>J'ai déjà un compte</button>
				<button class="btn" type="button" onclick={resume}>Changer d'adresse</button>
			</div>
		</form>
	{/if}
</section>
{#if !proof}
	<details class="paper">
		<summary>Autres moyens : clé d'accès, code de secours{known ? '' : ', compte sans e-mail'}</summary>
		<div class="stack">
			{@render existing()}
			{#if !known}{@render withoutEmail()}{/if}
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
