<script lang="ts">
	import Marcassin from '#lib/composants/Marcassin.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, local, messages } from '#lib/etat/app.svelte.ts';
	import { garderEtape, lireEtape } from '#lib/etat/entree.ts';
	import { copier, telecharger } from '#lib/etat/outils.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import { synchro } from '#lib/etat/synchro.svelte.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Acces from '#lib/compte/Acces.svelte';
	import Entrer, { type Entree } from '#lib/compte/Entrer.svelte';

	let etat = $state<'charge' | 'pret' | 'sans-serveur'>('charge');
	let nom = $state('');
	let code = $state('');
	let erreur = $state('');
	let occupe = $state(false);
	let secours = $state('');
	let locaux = $state(0);
	let quitter = $state(false);
	let partout = $state(false);
	let effacer = $state(false);
	/** Le site envoie des courriels : on entre avec un code. */
	let parEmail = $state(false);
	/** Change quand un moyen d'entrer est ajouté. */
	let version = $state(0);

	/** Le serveur sait lire les photos : son gérant a besoin de l'identifiant pour autoriser ce compte. */
	let photos = $state(false);
	const idCompte = $derived(app.compte?.id);
	$effect(() => {
		photos = false;
		if (!idCompte) return;
		let fini = false;
		appeler<{ photos?: object | null }>('GET', '/moi').then((d) => !fini && (photos = !!d.photos), () => {});
		return () => (fini = true);
	});

	const compter = async () => (locaux = (await synchro.locaux()).length);
	onMount(async () => {
		try {
			await app.depot();
			await compter();
			const moyens = appeler<{ moyens?: { email: boolean } }>('GET', '/etat').then((d) => (parEmail = Boolean(d.moyens?.email)));
			if (app.compte) moyens.catch(() => {});
			else await moyens;
			etat = 'pret';
		} catch (e) {
			etat = 'sans-serveur';
			erreur = direErreur(e);
		}
	});

	async function tenter(f: () => Promise<void>) {
		if (occupe) return;
		occupe = true;
		erreur = '';
		try {
			await f();
		} catch (e) {
			const refus = e instanceof Error && ['NotAllowedError', 'AbortError'].includes(e.name);
			erreur = refus ? "La demande a été annulée ou a expiré. Réessayez, ou utilisez un code de secours." : direErreur(e);
		} finally {
			occupe = false;
		}
	}
	async function entrer(d: Entree) {
		if (d.secours) secours = d.secours;
		await synchro.connecte(d);
		/* L'adresse vient d'être prouvée, puis le compte ouvert autrement : elle le rejoint. */
		const p = lireEtape('preuve');
		if (p) {
			garderEtape('preuve', null);
			await appeler('POST', '/acces/rattacher', { preuve: p.preuve }).catch((e) => messages.dire(direErreur(e)));
			version++;
		}
		await compter();
		/* Une invitation attendait ce compte. Le code de secours, s'il y en a un, se note d'abord. */
		if (local('invitation') && !d.secours) await goto(resolve('/relier'));
	}
	const inscrire = (e: SubmitEvent) => {
		e.preventDefault();
		return tenter(async () => {
			if (!nom.trim()) throw new Error('Écrivez votre nom, ou un pseudonyme.');
			const { startRegistration } = await import('@simplewebauthn/browser');
			const d = await appeler<{ defi: string; options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('POST', '/inscription', { nom });
			const reponse = await startRegistration({ optionsJSON: d.options });
			await entrer(await appeler<Entree>('POST', '/inscription/verifier', { defi: d.defi, reponse }));
		});
	};
	const connecter = () =>
		tenter(async () => {
			const { startAuthentication } = await import('@simplewebauthn/browser');
			const d = await appeler<{ defi: string; options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>('POST', '/connexion', {});
			const reponse = await startAuthentication({ optionsJSON: d.options });
			await entrer(await appeler<Entree>('POST', '/connexion/verifier', { defi: d.defi, reponse }));
		});
	const secourir = (e: SubmitEvent) => {
		e.preventDefault();
		return tenter(async () => entrer(await appeler<Entree>('POST', '/connexion/secours', { code })));
	};
	const nouvelleCle = () =>
		tenter(async () => {
			const { startRegistration } = await import('@simplewebauthn/browser');
			const d = await appeler<{ defi: string; options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('POST', '/cles', {});
			const reponse = await startRegistration({ optionsJSON: d.options });
			await appeler('POST', '/cles/verifier', { defi: d.defi, reponse });
			version++;
			messages.dire("Clé d'accès ajoutée pour cet appareil.");
		});
	const nouveauCode = () =>
		tenter(async () => {
			secours = (await appeler<{ secours: string }>('POST', '/secours', {})).secours;
			version++;
		});
	const importer = () =>
		tenter(async () => {
			await synchro.ajouterAuCompte();
			await compter();
			messages.dire('Vos données sont dans votre compte.');
		});
	const partir = (garder: boolean) =>
		tenter(async () => {
			await synchro.lancer();
			const reste = (await (await app.depot()).file()).length;
			if (!garder && reste) throw new Error(`${reste} modification${reste > 1 ? 's ne sont' : " n'est"} pas encore dans le compte. Retrouvez le réseau, ou gardez une copie ici.`);
			await appeler('POST', '/deconnexion', {}).catch(() => {});
			await synchro.oublierCompte(garder);
			quitter = false;
			await compter();
		});
	/** Cet appareil garde ses parties et attend une reconnexion, comme les autres. */
	const deconnecterPartout = () =>
		tenter(async () => {
			await synchro.lancer();
			await appeler('POST', '/deconnexion/partout', {});
			synchro.etat = 'deconnecte';
			partout = false;
			messages.dire('Tous vos appareils sont déconnectés.');
		});
	const supprimer = () =>
		tenter(async () => {
			await appeler('DELETE', '/compte');
			await synchro.oublierCompte(true);
			effacer = false;
			await compter();
			messages.dire('Compte supprimé. Vos parties restent sur cet appareil.');
		});
	const exporter = () =>
		tenter(async () => telecharger('marquassin-compte.json', JSON.stringify(await appeler('GET', '/compte/export')), 'application/json'));
</script>

<svelte:head><title>Compte, Marquassin</title></svelte:head>
<div class="pile large">
	<h1>{!app.compte ? 'Compte' : synchro.etat === 'deconnecte' ? `Reconnectez-vous, ${app.compte.nom}` : app.compte.nom}</h1>

	{#if app.horsLigne}
		<div class="reseau"><Marcassin pose="endormie" /><p>Pas de réseau. Vos parties continuent de s'enregistrer sur cet appareil.</p></div>
	{/if}

	{#if secours}
		<section class="papier pile serre" aria-labelledby="code" role="alert">
			<h2 id="code">Notez votre code de secours</h2>
			<p>Il ouvre votre compte si vous perdez votre appareil. Il ne sera plus affiché, et un ancien code ne marche plus.</p>
			<p class="code">{secours}</p>
			<div class="rang">
				<button class="btn" type="button" onclick={() => navigator.clipboard.writeText(secours).then(() => messages.dire('Code copié.'), () => messages.dire('Copie refusée. Recopiez le code à la main.'))}>Copier</button>
				<button class="btn principal" type="button" onclick={() => { secours = ''; if (local('invitation')) void goto(resolve('/relier')); }}>C'est noté</button>
			</div>
		</section>
	{/if}
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}

	{#if etat === 'charge'}
		<p>Lecture du compte…</p>
	{:else if etat === 'sans-serveur'}
		<p>Vous pouvez jouer sans compte. Pour garder vos parties ailleurs, utilisez l'export dans les <a href={resolve('/reglages')}>réglages</a>.</p>
	{:else if app.compte && synchro.etat !== 'deconnecte'}
		<section class="papier pile serre" aria-labelledby="sync">
			<h2 id="sync">Synchronisation</h2>
			<p role="status">
				{#if app.horsLigne}Hors ligne. Vos parties partiront au retour du réseau.
				{:else if synchro.etat === 'en-cours'}Synchronisation en cours…
				{:else if synchro.etat === 'erreur'}{synchro.message}
				{:else}Tout est à jour{synchro.derniere ? `, ${new Date(synchro.derniere).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}` : ''}.{/if}
			</p>
			{#if locaux}
				<p>{locaux} élément{locaux > 1 ? 's sont' : ' est'} seulement sur cet appareil : parties, joueurs ou feuilles.</p>
				<div><button class="btn principal" type="button" disabled={occupe} onclick={importer}>Tout ajouter à mon compte</button></div>
			{/if}
			<div class="rang">
				<button class="btn" type="button" onclick={() => synchro.lancer()}>Synchroniser maintenant</button>
			</div>
		</section>
		<section class="papier pile serre" aria-labelledby="proches">
			<h2 id="proches">Proches</h2>
			{#if app.liens}<p>Votre identifiant : <strong class="identifiant">{app.liens.identifiant}</strong></p>{/if}
			<p>{app.liens?.proches.length ? `Relié à ${enumerer(app.liens.proches.map((p) => p.nom))}.` : 'Invitez un proche depuis sa carte de joueur : chacun retrouve les parties jouées ensemble.'}</p>
			<div><a class="btn" href={resolve('/joueurs')}>Mes joueurs</a></div>
		</section>
		<section class="papier pile serre" aria-labelledby="acces">
			<h2 id="acces">Accès et données</h2>
			<Acces {parEmail} {version} {occupe} {nouvelleCle} {nouveauCode} />
			<div class="rang">
				<button class="btn" type="button" disabled={occupe} onclick={exporter}>Exporter mon compte</button>
				<button class="btn" type="button" onclick={() => (quitter = true)}>Se déconnecter</button>
				<button class="btn" type="button" onclick={() => (partout = true)}>Déconnecter tous mes appareils</button>
				<button class="btn danger" type="button" onclick={() => (effacer = true)}>Supprimer le compte</button>
			</div>
			{#if photos}
				<p>Identifiant du compte, à donner à la personne qui gère ce site pour lire des photos : <span class="identifiant">{app.compte.id}</span></p>
				<div><button class="btn" type="button" onclick={() => copier(app.compte!.id, 'Identifiant copié.', "La copie a été refusée par le navigateur. Recopiez l'identifiant à la main.")}>Copier l'identifiant</button></div>
			{/if}
		</section>
	{:else}
		{#if !app.compte}<p>Le compte est facultatif. Il garde vos parties sur plusieurs appareils et ouvre les classements en famille.{#if !parEmail} Pas de mot de passe : votre empreinte, votre visage ou le code de votre appareil suffit.{/if}</p>{/if}
		{#snippet existant()}
				<div><button class="btn principal" type="button" disabled={occupe} onclick={connecter}>{parEmail ? "Entrer avec une clé d'accès" : 'Se connecter'}</button></div>
				<details>
					<summary>Utiliser un code de secours</summary>
					<form class="pile serre" onsubmit={secourir}>
						<div class="champ"><label for="secours">Code de secours</label><input id="secours" bind:value={code} autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" /></div>
						<div><button class="btn" type="submit" disabled={occupe}>Ouvrir mon compte</button></div>
					</form>
				</details>
		{/snippet}
		{#snippet inscription()}
					<form class="pile serre" onsubmit={inscrire}>
						<div class="champ">
							<label for="nom">Nom ou pseudonyme</label>
							<input id="nom" bind:value={nom} maxlength="40" autocomplete="nickname" aria-describedby="nom-aide" />
							<p class="discret" id="nom-aide">Visible seulement par les membres de vos groupes.</p>
						</div>
						<div><button class={['btn', { principal: !parEmail }]} type="submit" disabled={occupe}>Créer mon compte{parEmail ? ' sans e-mail' : ''}</button></div>
					</form>
		{/snippet}
		{#if parEmail}
			<Entrer connu={Boolean(app.compte)} {entrer} {existant} sansEmail={inscription} />
		{:else}
			<div class="deux">
				<section class="papier pile serre" aria-labelledby="connexion">
					<h2 id="connexion">J'ai un compte</h2>
					{@render existant()}
				</section>
				{#if !app.compte}
					<section class="papier pile serre" aria-labelledby="inscription">
						<h2 id="inscription">Créer un compte</h2>
						{@render inscription()}
					</section>
				{/if}
			</div>
		{/if}
		{#if app.compte}<div><button class="btn" type="button" onclick={() => (quitter = true)}>Changer de compte</button></div>{/if}
		<p><a href={resolve('/confidentialite')}>Ce que le serveur enregistre</a></p>
	{/if}
</div>

<Dialogue titre="Se déconnecter" bind:ouvert={quitter}>
	<p>Voulez-vous garder une copie de vos parties sur cet appareil ? Sur un téléphone prêté, retirez-les.</p>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	<button class="btn principal" type="button" disabled={occupe} onclick={() => partir(true)}>Garder une copie ici</button>
	<button class="btn" type="button" disabled={occupe} onclick={() => partir(false)}>Retirer de cet appareil</button>
</Dialogue>
<Dialogue titre="Déconnecter tous mes appareils" bind:ouvert={partout}>
	<p>Il faudra se reconnecter sur chaque appareil, celui-ci compris. Les parties déjà présentes sur un appareil y restent.</p>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	<button class="btn" type="button" onclick={() => (partout = false)}>Rester connecté</button>
	<button class="btn principal" type="button" disabled={occupe} onclick={deconnecterPartout}>Tout déconnecter</button>
</Dialogue>
<Dialogue titre="Supprimer le compte" bind:ouvert={effacer}>
	<p>Le compte, ses parties et ses clés seront effacés du serveur pour toujours. Les parties partagées dans un groupe y restent, et celles que voient vos proches passent à l'un d'eux. Une copie de tout reste sur cet appareil.</p>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	<button class="btn" type="button" onclick={() => (effacer = false)}>Garder mon compte</button>
	<button class="btn danger" type="button" disabled={occupe} onclick={supprimer}>Supprimer définitivement</button>
</Dialogue>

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
