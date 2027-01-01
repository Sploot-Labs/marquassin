<script lang="ts">
	import { callApi } from '#lib/shared/api.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import { readStep } from '../services/entry-step.ts';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import CodeForm from './CodeForm.svelte';

	interface AccessInfo {
		email: string | null;
		passkeys: number;
		recoveryCode: boolean;
	}
	/** `byEmail`: the site sends e-mails. `version` changes when a key or a code is added. */
	let {
		byEmail,
		version,
		busy,
		onNewKey,
		onNewCode
	}: { byEmail: boolean; version: number; busy: boolean; onNewKey: () => void; onNewCode: () => void } = $props();

	let access = $state.raw<AccessInfo | null>(null);
	/* A code was awaited before the reload: go back to it. */
	let editing = $state(Boolean(readStep('/access/email')));
	let invite = $state(localSetting('invite-email') !== 'no');

	$effect(() => {
		void version;
		callApi<AccessInfo>('GET', '/access').then((a) => (access = a), () => {});
	});
	async function update(a: AccessInfo) {
		access = a;
		editing = false;
		messages.say('Votre adresse e-mail est enregistrée.');
	}
</script>

{#if access && byEmail && !access.email && invite}
	<div class="prompt">
		<p>Ajoutez votre e-mail pour retrouver votre compte plus facilement.</p>
		<div class="line">
			<button class="btn primary" type="button" onclick={() => (editing = true)}>Ajouter mon e-mail</button>
			<button class="btn" type="button" onclick={() => { invite = false; localSetting('invite-email', 'no'); }}>Plus tard</button>
		</div>
	</div>
{/if}
<ul class="methods">
	{#if byEmail || access?.email}
		<li>
			<span><strong>E-mail</strong> <span class="value">{access ? (access.email ?? 'aucun') : ''}</span></span>
			{#if byEmail}<button class="btn" type="button" aria-label={access?.email ? "Changer l'e-mail" : 'Ajouter un e-mail'} onclick={() => (editing = true)}>{access?.email ? 'Changer' : 'Ajouter'}</button>{/if}
		</li>
	{/if}
	<li><span><strong>Clés d'accès</strong> <span class="value">{access?.passkeys ?? ''}</span></span><button class="btn" type="button" disabled={busy} onclick={onNewKey}>Ajouter une clé pour cet appareil</button></li>
	<li><span><strong>Code de secours</strong> <span class="value">{access ? (access.recoveryCode ? 'créé' : 'aucun') : ''}</span></span><button class="btn" type="button" disabled={busy} onclick={onNewCode}>Nouveau code de secours</button></li>
</ul>
{#if access?.email && !access.passkeys && !access.recoveryCode}
	<p class="quiet">Si vous perdez cette boîte e-mail, vous perdez ce compte. Une clé ou un code de secours l'évite.</p>
{/if}

<Dialog title="Votre e-mail" bind:open={editing}>
	<CodeForm path="/access/email" title={access?.email ? 'Nouvelle adresse' : 'Ajouter une adresse'} help="Elle sert à entrer dans votre compte, et à rien d'autre." onDone={update} />
</Dialog>

<style>
	.methods {
		display: grid;
	}
	.methods li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding-block: 0.5rem;
	}
	.methods li + li {
		border-top: 1px solid var(--stroke);
	}
	.value {
		margin-left: 0.5rem;
		overflow-wrap: anywhere;
	}
	.prompt {
		display: grid;
		gap: 0.75rem;
	}
</style>
