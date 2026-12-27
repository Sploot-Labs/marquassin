<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { app, messages, type Groupe, type Liens } from '#lib/etat/app.svelte.ts';
	import { cartes, garderLiens, mettreAuCompte } from '#lib/etat/liens.ts';
	import { nouveauJoueur } from '#lib/etat/outils.ts';
	import { nouvelId } from '#lib/moteur/partie.ts';
	import { synchro } from '#lib/etat/synchro.svelte.ts';
	import { ecrireNombre } from '#lib/moteur/textes.ts';
	import type { Ligue, Statistiques } from '#lib/moteur/stats.ts';
	import type { Joueur } from '#lib/moteur/types.ts';
	import Classement from '#lib/composants/Classement.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';

	interface Detail {
		groupe: Groupe;
		membres: { id: string; nom: string; role: string }[];
		familles: { id: string; nom: string }[];
		classement: Statistiques;
		ligue: Ligue | null;
	}
	let pret = $state(false);
	let choisi = $state('');
	let detail = $state.raw<Detail | null>(null);
	let joueurs = $state.raw<Joueur[]>([]);
	let erreur = $state('');
	let nom = $state('');
	let code = $state('');
	let avec = $state('');
	let lu = $state<{ usage: string; groupe: string } | null>(null);
	let invitation = $state<{ code: string; usage: string } | null>(null);
	let confirmer = $state('');

	const admin = $derived(detail?.groupe.role === 'admin');
	const administres = $derived(app.groupes.filter((g) => g.role === 'admin'));
	const duGroupe = $derived(joueurs.filter((j) => j.partage.type === 'groupe' && j.partage.id === choisi));
	const carte = (id: string) => app.liens?.alias[id] ?? id;
	const autres = $derived(cartes(joueurs).filter((j) => !duGroupe.some((x) => carte(x.id) === j.id)));
	/** Tant qu'on n'a pas dit qui l'on est dans ce groupe. */
	const inconnu = $derived(Boolean(app.liens) && !duGroupe.some((j) => carte(j.id) === app.liens?.moi));
	const libres = $derived(duGroupe.filter((j) => !app.liens?.fiches[j.id]?.compte));
	const nomDe = (id: string) => (id === detail?.groupe.id ? detail.groupe.nom : (detail?.familles.find((f) => f.id === id)?.nom ?? 'Groupe'));

	async function essayer(f: () => Promise<void>) {
		erreur = '';
		try {
			await f();
		} catch (e) {
			erreur = direErreur(e);
		}
	}
	async function ouvrir(id: string) {
		choisi = id;
		detail = null;
		invitation = null;
		confirmer = '';
		if (!id) return;
		await essayer(async () => {
			await synchro.lancer();
			joueurs = (await (await app.depot()).lister('joueur')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
			detail = await appeler<Detail>('GET', `/groupes/${id}`);
		});
	}
	onMount(async () => {
		await app.depot().catch(() => {});
		/* Le code voyage après le # : il n'atteint jamais les journaux du serveur. */
		const recu = /^#code=([\w-]{4,40})$/.exec(location.hash)?.[1];
		if (recu) code = recu;
		pret = true;
		if (!app.compte) return;
		if (recu) await lire();
		else await ouvrir(page.url.searchParams.get('id') ?? app.groupes[0]?.id ?? '');
		if (location.hash === '#creer') document.getElementById('creer')?.scrollIntoView();
	});
	const creer = (e: SubmitEvent) => {
		e.preventDefault();
		return essayer(async () => {
			const d = await appeler<{ id: string; groupes: Groupe[] }>('POST', '/groupes', { nom });
			await app.regler('groupes', d.groupes);
			nom = '';
			await ouvrir(d.id);
		});
	};
	const lire = (e?: SubmitEvent) => {
		e?.preventDefault();
		return essayer(async () => {
			lu = await appeler('POST', '/invitations/lire', { code });
			avec = administres[0]?.id ?? '';
		});
	};
	const accepter = () =>
		essayer(async () => {
			const d = await appeler<{ groupe: string; groupes: Groupe[] }>('POST', '/invitations/accepter', { code, avec });
			await app.regler('groupes', d.groupes);
			lu = null;
			code = '';
			history.replaceState(history.state, '', location.pathname);
			await ouvrir(d.groupe);
		});
	const inviter = (usage: 'membre' | 'ligue') =>
		essayer(async () => {
			invitation = { usage, ...(await appeler<{ code: string }>('POST', `/groupes/${choisi}/invitations`, { usage })) };
		});
	async function partager() {
		if (!invitation) return;
		const url = `${location.origin}${resolve('/groupes')}#code=${invitation.code}`;
		try {
			if (navigator.share) await navigator.share({ title: 'Invitation Marquassin', url });
			else {
				await navigator.clipboard.writeText(url);
				messages.dire('Lien copié.');
			}
		} catch {
			/* Partage refermé : le code reste affiché. */
		}
	}
	const quitter = () =>
		essayer(async () => {
			const d = await appeler<{ groupes: Groupe[] }>('DELETE', `/groupes/${choisi}/membres/${app.compte!.id}`);
			await app.regler('groupes', d.groupes);
			await ouvrir(d.groupes[0]?.id ?? '');
			messages.dire('Vous avez quitté le groupe.');
		});
	const exclure = (id: string) =>
		essayer(async () => {
			await appeler('DELETE', `/groupes/${choisi}/membres/${id}`);
			await ouvrir(choisi);
		});
	const delier = (id: string) =>
		essayer(async () => {
			await appeler('DELETE', `/groupes/${choisi}/familles/${id}`);
			await ouvrir(choisi);
		});
	const relire = async () => (joueurs = (await (await app.depot()).lister('joueur')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
	let occupe = false;
	const uneFois = (f: () => Promise<void>) =>
		essayer(async () => {
			if (occupe) return;
			occupe = true;
			try {
				await f();
				await relire();
			} finally {
				occupe = false;
			}
		});
	/** Le joueur garde sa carte, le groupe en reçoit une pour la même personne. */
	const ajouterJoueur = (j: Joueur) =>
		uneFois(async () => {
			await mettreAuCompte([j]);
			await garderLiens(await appeler<Liens>('POST', '/liens/groupe', { groupe: choisi, joueur: j.id }));
		});
	const moiIci = (j: Joueur | null) =>
		uneFois(async () => {
			const depot = await app.depot();
			let moi = j?.id ?? app.liens?.moi;
			if (!moi) {
				const n = nouveauJoueur(app.compte!.nom, joueurs, nouvelId(), { type: 'groupe', id: choisi });
				await depot.enregistrer('joueur', n);
				await mettreAuCompte([]);
				moi = n.id;
			} else if (!j) await appeler('POST', '/liens/groupe', { groupe: choisi, joueur: moi });
			await garderLiens(await appeler<Liens>('POST', '/liens/moi', { joueur: moi }));
			messages.dire(`Vous jouez dans ${detail!.groupe.nom}.`);
		});
</script>

<svelte:head><title>{detail ? `Groupe ${detail.groupe.nom}` : 'Famille et amis'}, Marquassin</title></svelte:head>
<div class="pile ecran large">
	<div><a class="btn" href={resolve('/joueurs')}>Mes joueurs</a></div>
	<h1>Famille et amis</h1>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}

	{#if pret && !app.compte}
		<p>Un groupe réunit une famille ou des amis : parties, joueurs, feuilles et classement sont communs. Il faut un compte pour en créer un ou en rejoindre un.{#if code} Votre invitation sera à rouvrir ensuite, gardez son lien.{/if}</p>
		<div><a class="btn principal" href={resolve('/compte')}>Créer un compte ou se connecter</a></div>
	{:else if pret}
		{#if lu}
			<section class="papier pile serre" aria-labelledby="inv">
				<h2 id="inv">Invitation de {lu.groupe}</h2>
				{#if lu.usage === 'membre'}
					<p>Vous verrez les parties et les joueurs du groupe. Ses membres verront votre nom et les parties que vous y enregistrez.</p>
				{:else}
					<p>Les deux familles compareront leurs records par jeu. Aucun nom de joueur n'est montré à l'autre.</p>
					{#if administres.length}
						<div class="champ"><label for="avec">Comparer avec</label><select id="avec" bind:value={avec}>{#each administres as g (g.id)}<option value={g.id}>{g.nom}</option>{/each}</select></div>
					{:else}<p>Créez d'abord votre propre groupe, puis rouvrez cette invitation.</p>{/if}
				{/if}
				<div class="rang">
					{#if lu.usage === 'membre' || administres.length}<button class="btn principal" type="button" onclick={accepter}>Accepter</button>{/if}
					<button class="btn" type="button" onclick={() => { lu = null; code = ''; void ouvrir(app.groupes[0]?.id ?? ''); }}>Ignorer</button>
				</div>
			</section>
		{/if}

		{#if app.groupes.length > 1}
			<div class="champ"><label for="g">Groupe</label><select id="g" value={choisi} onchange={(e) => ouvrir(e.currentTarget.value)}>{#each app.groupes as g (g.id)}<option value={g.id}>{g.nom}</option>{/each}</select></div>
		{/if}

		{#if detail}
			{const d = $derived(detail)}
			<h2 class="nom">{d.groupe.nom}</h2>
			{#if inconnu}
				<section class="papier pile serre" aria-labelledby="qui">
					<h3 id="qui">Qui êtes-vous dans ce groupe ?</h3>
					<p>Touchez votre nom : ses parties seront les vôtres. Vous serez relié aux membres qui se sont aussi reconnus, et chacun verra les statistiques de l'autre et les parties jouées ensemble.</p>
					<div class="rang">
						{#each libres as j (j.id)}<button class="btn" type="button" aria-label="Je suis {j.nom}" onclick={() => moiIci(j)}><Jeton {...j} />{j.nom}</button>{/each}
						<button class="btn" type="button" onclick={() => moiIci(null)}>{libres.length ? 'Pas dans la liste, m\'ajouter' : 'M\'ajouter'}</button>
					</div>
				</section>
			{/if}
			<section class="pile serre" aria-labelledby="cl">
				<h3 id="cl">Classement du groupe</h3>
				{#if d.classement.joueurs.length}
					<Classement lignes={d.classement.joueurs} legende="Classement de {d.groupe.nom}, sur {d.classement.parties} partie{d.classement.parties > 1 ? 's' : ''}" />
					<ul class="records">
						{#each d.classement.jeux as j (j.id)}
							{#if j.record}<li class="papier"><strong>{j.nom}</strong><span>Record de {j.record.joueurs.join(', ')} : <b class="chiffres">{ecrireNombre(j.record.score)}</b></span></li>{/if}
						{/each}
					</ul>
				{:else}
					<p>Aucune partie terminée. En commençant une partie, choisissez « Groupe {d.groupe.nom} » pour l'enregistrer ici.</p>
				{/if}
			</section>

			<section class="papier pile serre" aria-labelledby="me">
				<h3 id="me">Membres</h3>
				<ul class="pile serre">
					{#each d.membres as m (m.id)}
						<li class="rang entre"><span>{m.nom}{m.role === 'admin' ? ', responsable' : ''}</span>
							{#if admin && m.id !== app.compte?.id}
								{#if confirmer === m.id}<button class="btn danger" type="button" onclick={() => exclure(m.id)}>Confirmer le retrait de {m.nom}</button>
								{:else}<button class="btn" type="button" aria-label="Retirer {m.nom} du groupe" onclick={() => (confirmer = m.id)}>Retirer</button>{/if}
							{/if}
						</li>
					{/each}
				</ul>
				{#if admin}<div><button class="btn" type="button" onclick={() => inviter('membre')}>Inviter quelqu'un</button></div>{/if}
			</section>

			{#if invitation}
				<section class="papier pile serre" role="alert">
					<h3>{invitation.usage === 'ligue' ? 'Code pour une autre famille' : `Code pour rejoindre ${d.groupe.nom}`}</h3>
					<p class="code">{invitation.code}</p>
					<p>Valable 7 jours. Quiconque l'a peut {invitation.usage === 'ligue' ? 'se comparer à votre groupe' : 'rejoindre le groupe et voir ses parties'}.</p>
					<div><button class="btn principal" type="button" onclick={partager}>Partager le lien</button></div>
				</section>
			{/if}
			<section class="papier pile serre" aria-labelledby="jo">
				<h3 id="jo">Joueurs du groupe</h3>
				<p class="discret">Un joueur n'a pas besoin de compte. Les enfants peuvent figurer sous un pseudonyme.</p>
				<ul class="rang">{#each duGroupe as j (j.id)}<li class="rang joueur"><Jeton {...j} />{j.nom}</li>{:else}<li>Aucun pour l'instant.</li>{/each}</ul>
				{#if autres.length}
					<div class="rang">{#each autres as j (j.id)}<button class="btn" type="button" aria-label="Ajouter {j.nom} au groupe" onclick={() => ajouterJoueur(j)}><Jeton {...j} />Ajouter {j.nom}</button>{/each}</div>
				{/if}
			</section>

			<section class="pile serre" aria-labelledby="li">
				<h3 id="li">Entre familles</h3>
				{#if d.familles.length && d.ligue}
					{#if d.ligue.classement.length}
						<ol class="papier pile serre">
							{#each d.ligue.classement as l (l.groupe)}<li class="ligue"><span class="chiffres">{l.rang}</span><strong>{nomDe(l.groupe)}</strong><span class="chiffres">{l.place} <span class="discret">sur 100, {l.jeux} jeu{l.jeux > 1 ? 'x' : ''}</span></span></li>{/each}
						</ol>
						{#each d.ligue.jeux as j (j.id)}
							<div class="papier"><h4>{j.nom}</h4><ol>{#each j.groupes as g (g.groupe)}<li class="ligue"><span class="chiffres">{g.rang}</span><span>{nomDe(g.groupe)}</span><b class="chiffres">{ecrireNombre(g.record)}</b></li>{/each}</ol></div>
						{/each}
					{:else}<p>Le classement apparaîtra dès que deux familles auront terminé une partie du même jeu.</p>{/if}
					{#if admin}<div class="rang">{#each d.familles as f (f.id)}<button class="btn" type="button" onclick={() => delier(f.id)}>Ne plus se comparer à {f.nom}</button>{/each}</div>{/if}
				{:else}<p>Reliez une autre famille pour comparer vos records, jeu par jeu.</p>{/if}
				{#if admin}<div><button class="btn" type="button" onclick={() => inviter('ligue')}>Inviter une autre famille</button></div>{/if}
			</section>

			<div class="rang">
				{#if confirmer === 'quitter'}
					<p>{d.membres.length === 1 ? 'Vous êtes seul : le groupe et ses parties seront supprimés pour toujours.' : 'Les parties du groupe quitteront cet appareil.'}</p>
					<button class="btn danger" type="button" onclick={quitter}>Quitter définitivement</button><button class="btn" type="button" onclick={() => (confirmer = '')}>Rester</button>
				{:else}<button class="btn danger" type="button" onclick={() => (confirmer = 'quitter')}>Quitter le groupe</button>{/if}
			</div>
		{/if}

		<div class="deux" id="creer">
			<form class="papier pile serre" onsubmit={creer}>
				<h2>Créer un groupe</h2>
				<div class="champ"><label for="nom">Nom du groupe</label><input id="nom" bind:value={nom} maxlength="40" autocomplete="off" /></div>
				<div><button class="btn" type="submit">Créer le groupe</button></div>
			</form>
			<form class="papier pile serre" onsubmit={lire}>
				<h2>J'ai une invitation</h2>
				<div class="champ"><label for="code">Code d'invitation</label><input id="code" bind:value={code} autocomplete="off" autocapitalize="characters" spellcheck="false" /></div>
				<div><button class="btn" type="submit">Voir l'invitation</button></div>
			</form>
		</div>
	{/if}
</div>

<style>
	.large {
		max-width: 56rem;
	}
	.nom {
		font-size: 1.6rem;
	}
	.records,
	.deux {
		display: grid;
		gap: 0.5rem;
		grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
	}
	.records li {
		display: grid;
	}
	.joueur {
		min-height: 2.5rem;
		padding-right: 0.75rem;
	}
	.entre {
		justify-content: space-between;
		min-height: 3rem;
	}
	.ligue {
		display: grid;
		grid-template-columns: 1.5rem minmax(0, 1fr) auto;
		gap: 0.75rem;
		padding-block: 0.35rem;
	}
	h4 {
		margin: 0;
	}
	.code {
		font-size: 1.5rem;
		font-weight: 750;
		letter-spacing: 0.05em;
	}
</style>
