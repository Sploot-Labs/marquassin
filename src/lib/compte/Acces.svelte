<script lang="ts">
	import { appeler } from '#lib/etat/api.ts';
	import { local, messages } from '#lib/etat/app.svelte.ts';
	import { lireEtape } from '#lib/etat/entree.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import ParCode from './ParCode.svelte';

	interface Acces {
		email: string | null;
		cles: number;
		secours: boolean;
	}
	/** `parEmail` : le site envoie des courriels. `version` change quand une clé ou un code est ajouté. */
	let {
		parEmail,
		version,
		occupe,
		nouvelleCle,
		nouveauCode
	}: { parEmail: boolean; version: number; occupe: boolean; nouvelleCle: () => void; nouveauCode: () => void } = $props();

	let acces = $state.raw<Acces | null>(null);
	/* Un code était attendu avant le rechargement : on y revient. */
	let edition = $state(Boolean(lireEtape('/acces/email')));
	let invite = $state(local('invite-email') !== 'non');

	$effect(() => {
		void version;
		appeler<Acces>('GET', '/acces').then((a) => (acces = a), () => {});
	});
	async function change(a: Acces) {
		acces = a;
		edition = false;
		messages.dire('Votre adresse e-mail est enregistrée.');
	}
</script>

{#if acces && parEmail && !acces.email && invite}
	<div class="invite">
		<p>Ajoutez votre e-mail pour retrouver votre compte plus facilement.</p>
		<div class="rang">
			<button class="btn principal" type="button" onclick={() => (edition = true)}>Ajouter mon e-mail</button>
			<button class="btn" type="button" onclick={() => { invite = false; local('invite-email', 'non'); }}>Plus tard</button>
		</div>
	</div>
{/if}
<ul class="moyens">
	{#if parEmail || acces?.email}
		<li>
			<span><strong>E-mail</strong> <span class="valeur">{acces ? (acces.email ?? 'aucun') : ''}</span></span>
			{#if parEmail}<button class="btn" type="button" aria-label={acces?.email ? "Changer l'e-mail" : 'Ajouter un e-mail'} onclick={() => (edition = true)}>{acces?.email ? 'Changer' : 'Ajouter'}</button>{/if}
		</li>
	{/if}
	<li><span><strong>Clés d'accès</strong> <span class="valeur">{acces?.cles ?? ''}</span></span><button class="btn" type="button" disabled={occupe} onclick={nouvelleCle}>Ajouter une clé pour cet appareil</button></li>
	<li><span><strong>Code de secours</strong> <span class="valeur">{acces ? (acces.secours ? 'créé' : 'aucun') : ''}</span></span><button class="btn" type="button" disabled={occupe} onclick={nouveauCode}>Nouveau code de secours</button></li>
</ul>
{#if acces?.email && !acces.cles && !acces.secours}
	<p class="discret">Si vous perdez cette boîte e-mail, vous perdez ce compte. Une clé ou un code de secours l'évite.</p>
{/if}

<Dialogue titre="Votre e-mail" bind:ouvert={edition}>
	<ParCode chemin="/acces/email" titre={acces?.email ? 'Nouvelle adresse' : 'Ajouter une adresse'} aide="Elle sert à entrer dans votre compte, et à rien d'autre." fini={change} />
</Dialogue>

<style>
	.moyens {
		display: grid;
	}
	.moyens li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding-block: 0.5rem;
	}
	.moyens li + li {
		border-top: 1px solid var(--trait);
	}
	.valeur {
		margin-left: 0.5rem;
		overflow-wrap: anywhere;
	}
	.invite {
		display: grid;
		gap: 0.75rem;
	}
</style>
