<script lang="ts">
	import Boar from '#lib/shared/components/Boar.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { readStep, saveStep } from '#lib/domains/accounts/services/entry-step.ts';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { copyText, downloadFile } from '#lib/shared/device.ts';
	import { joinNames } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { localSetting } from '#lib/shared/storage/local.ts';
	import { sync } from '#lib/shared/sync/sync.svelte.ts';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import Access from '#lib/domains/accounts/components/Access.svelte';
	import SignIn, { type SignInResult } from '#lib/domains/accounts/components/SignIn.svelte';

	let status = $state<'charge' | 'pret' | 'sans-serveur'>('charge');
	let name = $state('');
	let code = $state('');
	let error = $state('');
	let busy = $state(false);
	let recoveryCode = $state('');
	let localCount = $state(0);
	let leaving = $state(false);
	let everywhere = $state(false);
	let erasing = $state(false);
	/** The site sends e-mails: sign in with a code. */
	let byEmail = $state(false);
	/** Changes when a way to sign in is added. */
	let version = $state(0);

	/** The server can read photos: its manager needs the id to allow this account. */
	let photos = $state(false);
	const accountId = $derived(app.account?.id);
	$effect(() => {
		photos = false;
		if (!accountId) return;
		let done = false;
		callApi<{ photos?: object | null }>('GET', '/moi').then((d) => !done && (photos = !!d.photos), () => {});
		return () => (done = true);
	});

	const countLocal = async () => (localCount = (await sync.listLocal()).length);
	onMount(async () => {
		try {
			await app.store();
			await countLocal();
			const signInMethods = callApi<{ moyens?: { email: boolean } }>('GET', '/etat').then((d) => (byEmail = Boolean(d.moyens?.email)));
			if (app.account) signInMethods.catch(() => {});
			else await signInMethods;
			status = 'pret';
		} catch (e) {
			status = 'sans-serveur';
			error = errorText(e);
		}
	});

	async function attempt(f: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await f();
		} catch (e) {
			const cancelled = e instanceof Error && ['NotAllowedError', 'AbortError'].includes(e.name);
			error = cancelled ? "La demande a été annulée ou a expiré. Réessayez, ou utilisez un code de secours." : errorText(e);
		} finally {
			busy = false;
		}
	}
	async function onSignedIn(d: SignInResult) {
		if (d.secours) recoveryCode = d.secours;
		await sync.onSignedIn(d);
		/* The address was just proven, then the account opened another way: it joins it. */
		const p = readStep('preuve');
		if (p) {
			saveStep('preuve', null);
			await callApi('POST', '/acces/rattacher', { preuve: p.preuve }).catch((e) => messages.say(errorText(e)));
			version++;
		}
		await countLocal();
		/* An invitation was waiting for this account. The recovery code, if there is one, is written down first. */
		if (localSetting('invitation') && !d.secours) await goto(resolve('/relier'));
	}
	const register = (e: SubmitEvent) => {
		e.preventDefault();
		return attempt(async () => {
			if (!name.trim()) throw new Error('Écrivez votre nom, ou un pseudonyme.');
			const { startRegistration } = await import('@simplewebauthn/browser');
			const d = await callApi<{ defi: string; options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('POST', '/inscription', { nom: name });
			const response = await startRegistration({ optionsJSON: d.options });
			await onSignedIn(await callApi<SignInResult>('POST', '/inscription/verifier', { defi: d.defi, reponse: response }));
		});
	};
	const signIn = () =>
		attempt(async () => {
			const { startAuthentication } = await import('@simplewebauthn/browser');
			const d = await callApi<{ defi: string; options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>('POST', '/connexion', {});
			const response = await startAuthentication({ optionsJSON: d.options });
			await onSignedIn(await callApi<SignInResult>('POST', '/connexion/verifier', { defi: d.defi, reponse: response }));
		});
	const useRecoveryCode = (e: SubmitEvent) => {
		e.preventDefault();
		return attempt(async () => onSignedIn(await callApi<SignInResult>('POST', '/connexion/secours', { code })));
	};
	const newKey = () =>
		attempt(async () => {
			const { startRegistration } = await import('@simplewebauthn/browser');
			const d = await callApi<{ defi: string; options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('POST', '/cles', {});
			const response = await startRegistration({ optionsJSON: d.options });
			await callApi('POST', '/cles/verifier', { defi: d.defi, reponse: response });
			version++;
			messages.say("Clé d'accès ajoutée pour cet appareil.");
		});
	const newCode = () =>
		attempt(async () => {
			recoveryCode = (await callApi<{ secours: string }>('POST', '/secours', {})).secours;
			version++;
		});
	const addLocalData = () =>
		attempt(async () => {
			await sync.addAllToAccount();
			await countLocal();
			messages.say('Vos données sont dans votre compte.');
		});
	const leave = (keep: boolean) =>
		attempt(async () => {
			await sync.launch();
			const unsentCount = (await (await app.store()).queue()).length;
			if (!keep && unsentCount) throw new Error(`${unsentCount} modification${unsentCount > 1 ? 's ne sont' : " n'est"} pas encore dans le compte. Retrouvez le réseau, ou gardez une copie ici.`);
			await callApi('POST', '/deconnexion', {}).catch(() => {});
			await sync.forgetAccount(keep);
			leaving = false;
			await countLocal();
		});
	/** This device keeps its matches and waits to sign in again, like the others. */
	const signOutEverywhere = () =>
		attempt(async () => {
			await sync.launch();
			await callApi('POST', '/deconnexion/partout', {});
			sync.status = 'deconnecte';
			everywhere = false;
			messages.say('Tous vos appareils sont déconnectés.');
		});
	const deleteAccount = () =>
		attempt(async () => {
			await callApi('DELETE', '/compte');
			await sync.forgetAccount(true);
			erasing = false;
			await countLocal();
			messages.say('Compte supprimé. Vos parties restent sur cet appareil.');
		});
	const exportAccount = () =>
		attempt(async () => downloadFile('marquassin-compte.json', JSON.stringify(await callApi('GET', '/compte/export')), 'application/json'));
</script>

<svelte:head><title>Compte, Marquassin</title></svelte:head>
<div class="pile large">
	<h1>{!app.account ? 'Compte' : sync.status === 'deconnecte' ? `Reconnectez-vous, ${app.account.nom}` : app.account.nom}</h1>

	{#if app.offline}
		<div class="reseau"><Boar pose="endormie" /><p>Pas de réseau. Vos parties continuent de s'enregistrer sur cet appareil.</p></div>
	{/if}

	{#if recoveryCode}
		<section class="papier pile serre" aria-labelledby="code" role="alert">
			<h2 id="code">Notez votre code de secours</h2>
			<p>Il ouvre votre compte si vous perdez votre appareil. Il ne sera plus affiché, et un ancien code ne marche plus.</p>
			<p class="code">{recoveryCode}</p>
			<div class="rang">
				<button class="btn" type="button" onclick={() => navigator.clipboard.writeText(recoveryCode).then(() => messages.say('Code copié.'), () => messages.say('Copie refusée. Recopiez le code à la main.'))}>Copier</button>
				<button class="btn principal" type="button" onclick={() => { recoveryCode = ''; if (localSetting('invitation')) void goto(resolve('/relier')); }}>C'est noté</button>
			</div>
		</section>
	{/if}
	{#if error}<p class="erreur" role="alert">{error}</p>{/if}

	{#if status === 'charge'}
		<p>Lecture du compte…</p>
	{:else if status === 'sans-serveur'}
		<p>Vous pouvez jouer sans compte. Pour garder vos parties ailleurs, utilisez l'export dans les <a href={resolve('/reglages')}>réglages</a>.</p>
	{:else if app.account && sync.status !== 'deconnecte'}
		<section class="papier pile serre" aria-labelledby="sync">
			<h2 id="sync">Synchronisation</h2>
			<p role="status">
				{#if app.offline}Hors ligne. Vos parties partiront au retour du réseau.
				{:else if sync.status === 'en-cours'}Synchronisation en cours…
				{:else if sync.status === 'erreur'}{sync.message}
				{:else}Tout est à jour{sync.last ? `, ${new Date(sync.last).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}` : ''}.{/if}
			</p>
			{#if localCount}
				<p>{localCount} élément{localCount > 1 ? 's sont' : ' est'} seulement sur cet appareil : parties, joueurs ou feuilles.</p>
				<div><button class="btn principal" type="button" disabled={busy} onclick={addLocalData}>Tout ajouter à mon compte</button></div>
			{/if}
			<div class="rang">
				<button class="btn" type="button" onclick={() => sync.launch()}>Synchroniser maintenant</button>
			</div>
		</section>
		<section class="papier pile serre" aria-labelledby="proches">
			<h2 id="proches">Proches</h2>
			{#if app.links}<p>Votre identifiant : <strong class="identifiant">{app.links.identifiant}</strong></p>{/if}
			<p>{app.links?.proches.length ? `Relié à ${joinNames(app.links.proches.map((p) => p.nom))}.` : 'Invitez un proche depuis sa carte de joueur : chacun retrouve les parties jouées ensemble.'}</p>
			<div><a class="btn" href={resolve('/joueurs')}>Mes joueurs</a></div>
		</section>
		<section class="papier pile serre" aria-labelledby="acces">
			<h2 id="acces">Accès et données</h2>
			<Access {byEmail} {version} {busy} onNewKey={newKey} onNewCode={newCode} />
			<div class="rang">
				<button class="btn" type="button" disabled={busy} onclick={exportAccount}>Exporter mon compte</button>
				<button class="btn" type="button" onclick={() => (leaving = true)}>Se déconnecter</button>
				<button class="btn" type="button" onclick={() => (everywhere = true)}>Déconnecter tous mes appareils</button>
				<button class="btn danger" type="button" onclick={() => (erasing = true)}>Supprimer le compte</button>
			</div>
			{#if photos}
				<p>Identifiant du compte, à donner à la personne qui gère ce site pour lire des photos : <span class="identifiant">{app.account.id}</span></p>
				<div><button class="btn" type="button" onclick={() => copyText(app.account!.id, 'Identifiant copié.', "La copie a été refusée par le navigateur. Recopiez l'identifiant à la main.")}>Copier l'identifiant</button></div>
			{/if}
		</section>
	{:else}
		{#if !app.account}<p>Le compte est facultatif. Il garde vos parties sur plusieurs appareils et ouvre les classements en famille.{#if !byEmail} Pas de mot de passe : votre empreinte, votre visage ou le code de votre appareil suffit.{/if}</p>{/if}
		{#snippet existing()}
				<div><button class="btn principal" type="button" disabled={busy} onclick={signIn}>{byEmail ? "Entrer avec une clé d'accès" : 'Se connecter'}</button></div>
				<details>
					<summary>Utiliser un code de secours</summary>
					<form class="pile serre" onsubmit={useRecoveryCode}>
						<div class="champ"><label for="secours">Code de secours</label><input id="secours" bind:value={code} autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" /></div>
						<div><button class="btn" type="submit" disabled={busy}>Ouvrir mon compte</button></div>
					</form>
				</details>
		{/snippet}
		{#snippet registration()}
					<form class="pile serre" onsubmit={register}>
						<div class="champ">
							<label for="nom">Nom ou pseudonyme</label>
							<input id="nom" bind:value={name} maxlength="40" autocomplete="nickname" aria-describedby="nom-aide" />
							<p class="discret" id="nom-aide">Visible seulement par les membres de vos groupes.</p>
						</div>
						<div><button class={['btn', { principal: !byEmail }]} type="submit" disabled={busy}>Créer mon compte{byEmail ? ' sans e-mail' : ''}</button></div>
					</form>
		{/snippet}
		{#if byEmail}
			<SignIn known={Boolean(app.account)} onSignIn={onSignedIn} {existing} withoutEmail={registration} />
		{:else}
			<div class="deux">
				<section class="papier pile serre" aria-labelledby="connexion">
					<h2 id="connexion">J'ai un compte</h2>
					{@render existing()}
				</section>
				{#if !app.account}
					<section class="papier pile serre" aria-labelledby="inscription">
						<h2 id="inscription">Créer un compte</h2>
						{@render registration()}
					</section>
				{/if}
			</div>
		{/if}
		{#if app.account}<div><button class="btn" type="button" onclick={() => (leaving = true)}>Changer de compte</button></div>{/if}
		<p><a href={resolve('/confidentialite')}>Ce que le serveur enregistre</a></p>
	{/if}
</div>

<Dialog title="Se déconnecter" bind:open={leaving}>
	<p>Voulez-vous garder une copie de vos parties sur cet appareil ? Sur un téléphone prêté, retirez-les.</p>
	{#if error}<p class="erreur" role="alert">{error}</p>{/if}
	<button class="btn principal" type="button" disabled={busy} onclick={() => leave(true)}>Garder une copie ici</button>
	<button class="btn" type="button" disabled={busy} onclick={() => leave(false)}>Retirer de cet appareil</button>
</Dialog>
<Dialog title="Déconnecter tous mes appareils" bind:open={everywhere}>
	<p>Il faudra se reconnecter sur chaque appareil, celui-ci compris. Les parties déjà présentes sur un appareil y restent.</p>
	{#if error}<p class="erreur" role="alert">{error}</p>{/if}
	<button class="btn" type="button" onclick={() => (everywhere = false)}>Rester connecté</button>
	<button class="btn principal" type="button" disabled={busy} onclick={signOutEverywhere}>Tout déconnecter</button>
</Dialog>
<Dialog title="Supprimer le compte" bind:open={erasing}>
	<p>Le compte, ses parties et ses clés seront effacés du serveur pour toujours. Les parties partagées dans un groupe y restent, et celles que voient vos proches passent à l'un d'eux. Une copie de tout reste sur cet appareil.</p>
	{#if error}<p class="erreur" role="alert">{error}</p>{/if}
	<button class="btn" type="button" onclick={() => (erasing = false)}>Garder mon compte</button>
	<button class="btn danger" type="button" disabled={busy} onclick={deleteAccount}>Supprimer définitivement</button>
</Dialog>

<style>
	.reseau {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.identifiant {
		overflow-wrap: anywhere;
		font-variant-numeric: tabular-nums;
	}
	.large {
		max-width: 56rem;
	}
	.deux {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr));
		align-items: start;
	}
	.code {
		font-size: 1.35rem;
		font-weight: 750;
		letter-spacing: 0.05em;
		overflow-wrap: anywhere;
	}
	summary {
		min-height: 2.75rem;
		padding-block: 0.6rem;
		cursor: pointer;
	}
</style>
