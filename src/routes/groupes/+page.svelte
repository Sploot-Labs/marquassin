<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Group } from '#lib/domains/groups/model/group.ts';
	import { newPlayer } from '#lib/domains/players/model/appearance.ts';
	import type { Links } from '#lib/domains/players/model/links.ts';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import { visibleCards } from '#lib/domains/players/services/duplicates.ts';
	import { addToAccount, saveLinks } from '#lib/domains/players/services/links.ts';
	import type { League, Statistics } from '#lib/domains/stats/model/stats.ts';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { sync } from '#lib/shared/sync/sync.svelte.ts';
	import Ranking from '#lib/domains/stats/components/Ranking.svelte';
	import Token from '#lib/domains/players/components/Token.svelte';

	interface GroupDetail {
		groupe: Group;
		membres: { id: string; nom: string; role: string }[];
		familles: { id: string; nom: string }[];
		classement: Statistics;
		ligue: League | null;
	}
	let ready = $state(false);
	let chosen = $state('');
	let detail = $state.raw<GroupDetail | null>(null);
	let players = $state.raw<Player[]>([]);
	let error = $state('');
	let name = $state('');
	let code = $state('');
	let partnerId = $state('');
	let parsed = $state<{ usage: string; groupe: string } | null>(null);
	let invitation = $state<{ code: string; usage: string } | null>(null);
	let confirming = $state('');

	const admin = $derived(detail?.groupe.role === 'admin');
	const managed = $derived(app.groups.filter((g) => g.role === 'admin'));
	const inGroup = $derived(players.filter((j) => j.partage.type === 'groupe' && j.partage.id === chosen));
	const cardOf = (id: string) => app.links?.alias[id] ?? id;
	const otherCards = $derived(visibleCards(players).filter((j) => !inGroup.some((x) => cardOf(x.id) === j.id)));
	/** Until we said who we are in this group. */
	const unknownSelf = $derived(Boolean(app.links) && !inGroup.some((j) => cardOf(j.id) === app.links?.moi));
	const unlinked = $derived(inGroup.filter((j) => !app.links?.fiches[j.id]?.compte));
	const nameOf = (id: string) => (id === detail?.groupe.id ? detail.groupe.nom : (detail?.familles.find((f) => f.id === id)?.nom ?? 'Groupe'));

	async function attempt(f: () => Promise<void>) {
		error = '';
		try {
			await f();
		} catch (e) {
			error = errorText(e);
		}
	}
	async function openGroup(id: string) {
		chosen = id;
		detail = null;
		invitation = null;
		confirming = '';
		if (!id) return;
		await attempt(async () => {
			await sync.launch();
			players = (await (await app.store()).list('joueur')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
			detail = await callApi<GroupDetail>('GET', `/groupes/${id}`);
		});
	}
	onMount(async () => {
		await app.store().catch(() => {});
		/* The code travels after the #: it never reaches the logs of the server. */
		const receivedCode = /^#code=([\w-]{4,40})$/.exec(location.hash)?.[1];
		if (receivedCode) code = receivedCode;
		ready = true;
		if (!app.account) return;
		if (receivedCode) await useCode();
		else await openGroup(page.url.searchParams.get('id') ?? app.groups[0]?.id ?? '');
		if (location.hash === '#creer') document.getElementById('creer')?.scrollIntoView();
	});
	const createGroup = (e: SubmitEvent) => {
		e.preventDefault();
		return attempt(async () => {
			const d = await callApi<{ id: string; groupes: Group[] }>('POST', '/groupes', { nom: name });
			await app.setSetting('groups', d.groupes);
			name = '';
			await openGroup(d.id);
		});
	};
	const useCode = (e?: SubmitEvent) => {
		e?.preventDefault();
		return attempt(async () => {
			parsed = await callApi('POST', '/invitations/lire', { code });
			partnerId = managed[0]?.id ?? '';
		});
	};
	const acceptInvitation = () =>
		attempt(async () => {
			const d = await callApi<{ groupe: string; groupes: Group[] }>('POST', '/invitations/accepter', { code, avec: partnerId });
			await app.setSetting('groups', d.groupes);
			parsed = null;
			code = '';
			history.replaceState(history.state, '', location.pathname);
			await openGroup(d.groupe);
		});
	const inviteTo = (usage: 'membre' | 'ligue') =>
		attempt(async () => {
			invitation = { usage, ...(await callApi<{ code: string }>('POST', `/groupes/${chosen}/invitations`, { usage })) };
		});
	async function shareInvitation() {
		if (!invitation) return;
		const url = `${location.origin}${resolve('/groupes')}#code=${invitation.code}`;
		try {
			if (navigator.share) await navigator.share({ title: 'Invitation Marquassin', url });
			else {
				await navigator.clipboard.writeText(url);
				messages.say('Lien copié.');
			}
		} catch {
			/* Sharing closed: the code stays displayed. */
		}
	}
	const leaveGroup = () =>
		attempt(async () => {
			const d = await callApi<{ groupes: Group[] }>('DELETE', `/groupes/${chosen}/membres/${app.account!.id}`);
			await app.setSetting('groups', d.groupes);
			await openGroup(d.groupes[0]?.id ?? '');
			messages.say('Vous avez quitté le groupe.');
		});
	const removeMember = (id: string) =>
		attempt(async () => {
			await callApi('DELETE', `/groupes/${chosen}/membres/${id}`);
			await openGroup(chosen);
		});
	const unlinkPlayer = (id: string) =>
		attempt(async () => {
			await callApi('DELETE', `/groupes/${chosen}/familles/${id}`);
			await openGroup(chosen);
		});
	const reload = async () => (players = (await (await app.store()).list('joueur')).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
	let busy = false;
	const once = (f: () => Promise<void>) =>
		attempt(async () => {
			if (busy) return;
			busy = true;
			try {
				await f();
				await reload();
			} finally {
				busy = false;
			}
		});
	/** The player keeps their card, the group gets one for the same person. */
	const addPlayer = (j: Player) =>
		once(async () => {
			await addToAccount([j]);
			await saveLinks(await callApi<Links>('POST', '/liens/groupe', { groupe: chosen, joueur: j.id }));
		});
	const markMe = (j: Player | null) =>
		once(async () => {
			const store = await app.store();
			let me = j?.id ?? app.links?.moi;
			if (!me) {
				const n = newPlayer(app.account!.nom, players, newId(), { type: 'groupe', id: chosen });
				await store.save('joueur', n);
				await addToAccount([]);
				me = n.id;
			} else if (!j) await callApi('POST', '/liens/groupe', { groupe: chosen, joueur: me });
			await saveLinks(await callApi<Links>('POST', '/liens/moi', { joueur: me }));
			messages.say(`Vous jouez dans ${detail!.groupe.nom}.`);
		});
</script>

<svelte:head><title>{detail ? `Groupe ${detail.groupe.nom}` : 'Famille et amis'}, Marquassin</title></svelte:head>
<div class="pile ecran large">
	<div><a class="btn" href={resolve('/joueurs')}>Mes joueurs</a></div>
	<h1>Famille et amis</h1>
	{#if error}<p class="erreur" role="alert">{error}</p>{/if}

	{#if ready && !app.account}
		<p>Un groupe réunit une famille ou des amis : parties, joueurs, feuilles et classement sont communs. Il faut un compte pour en créer un ou en rejoindre un.{#if code} Votre invitation sera à rouvrir ensuite, gardez son lien.{/if}</p>
		<div><a class="btn principal" href={resolve('/compte')}>Créer un compte ou se connecter</a></div>
	{:else if ready}
		{#if parsed}
			<section class="papier pile serre" aria-labelledby="inv">
				<h2 id="inv">Invitation de {parsed.groupe}</h2>
				{#if parsed.usage === 'membre'}
					<p>Vous verrez les parties et les joueurs du groupe. Ses membres verront votre nom et les parties que vous y enregistrez.</p>
				{:else}
					<p>Les deux familles compareront leurs records par jeu. Aucun nom de joueur n'est montré à l'autre.</p>
					{#if managed.length}
						<div class="champ"><label for="avec">Comparer avec</label><select id="avec" bind:value={partnerId}>{#each managed as g (g.id)}<option value={g.id}>{g.nom}</option>{/each}</select></div>
					{:else}<p>Créez d'abord votre propre groupe, puis rouvrez cette invitation.</p>{/if}
				{/if}
				<div class="rang">
					{#if parsed.usage === 'membre' || managed.length}<button class="btn principal" type="button" onclick={acceptInvitation}>Accepter</button>{/if}
					<button class="btn" type="button" onclick={() => { parsed = null; code = ''; void openGroup(app.groups[0]?.id ?? ''); }}>Ignorer</button>
				</div>
			</section>
		{/if}

		{#if app.groups.length > 1}
			<div class="champ"><label for="g">Groupe</label><select id="g" value={chosen} onchange={(e) => openGroup(e.currentTarget.value)}>{#each app.groups as g (g.id)}<option value={g.id}>{g.nom}</option>{/each}</select></div>
		{/if}

		{#if detail}
			{const d = $derived(detail)}
			<h2 class="nom">{d.groupe.nom}</h2>
			{#if unknownSelf}
				<section class="papier pile serre" aria-labelledby="qui">
					<h3 id="qui">Qui êtes-vous dans ce groupe ?</h3>
					<p>Touchez votre nom : ses parties seront les vôtres. Vous serez relié aux membres qui se sont aussi reconnus, et chacun verra les statistiques de l'autre et les parties jouées ensemble.</p>
					<div class="rang">
						{#each unlinked as j (j.id)}<button class="btn" type="button" aria-label="Je suis {j.nom}" onclick={() => markMe(j)}><Token {...j} />{j.nom}</button>{/each}
						<button class="btn" type="button" onclick={() => markMe(null)}>{unlinked.length ? 'Pas dans la liste, m\'ajouter' : 'M\'ajouter'}</button>
					</div>
				</section>
			{/if}
			<section class="pile serre" aria-labelledby="cl">
				<h3 id="cl">Classement du groupe</h3>
				{#if d.classement.joueurs.length}
					<Ranking lines={d.classement.joueurs} caption="Classement de {d.groupe.nom}, sur {d.classement.parties} partie{d.classement.parties > 1 ? 's' : ''}" />
					<ul class="records">
						{#each d.classement.jeux as j (j.id)}
							{#if j.record}<li class="papier"><strong>{j.nom}</strong><span>Record de {j.record.joueurs.join(', ')} : <b class="chiffres">{formatNumber(j.record.score)}</b></span></li>{/if}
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
							{#if admin && m.id !== app.account?.id}
								{#if confirming === m.id}<button class="btn danger" type="button" onclick={() => removeMember(m.id)}>Confirmer le retrait de {m.nom}</button>
								{:else}<button class="btn" type="button" aria-label="Retirer {m.nom} du groupe" onclick={() => (confirming = m.id)}>Retirer</button>{/if}
							{/if}
						</li>
					{/each}
				</ul>
				{#if admin}<div><button class="btn" type="button" onclick={() => inviteTo('membre')}>Inviter quelqu'un</button></div>{/if}
			</section>

			{#if invitation}
				<section class="papier pile serre" role="alert">
					<h3>{invitation.usage === 'ligue' ? 'Code pour une autre famille' : `Code pour rejoindre ${d.groupe.nom}`}</h3>
					<p class="code">{invitation.code}</p>
					<p>Valable 7 jours. Quiconque l'a peut {invitation.usage === 'ligue' ? 'se comparer à votre groupe' : 'rejoindre le groupe et voir ses parties'}.</p>
					<div><button class="btn principal" type="button" onclick={shareInvitation}>Partager le lien</button></div>
				</section>
			{/if}
			<section class="papier pile serre" aria-labelledby="jo">
				<h3 id="jo">Joueurs du groupe</h3>
				<p class="discret">Un joueur n'a pas besoin de compte. Les enfants peuvent figurer sous un pseudonyme.</p>
				<ul class="rang">{#each inGroup as j (j.id)}<li class="rang joueur"><Token {...j} />{j.nom}</li>{:else}<li>Aucun pour l'instant.</li>{/each}</ul>
				{#if otherCards.length}
					<div class="rang">{#each otherCards as j (j.id)}<button class="btn" type="button" aria-label="Ajouter {j.nom} au groupe" onclick={() => addPlayer(j)}><Token {...j} />Ajouter {j.nom}</button>{/each}</div>
				{/if}
			</section>

			<section class="pile serre" aria-labelledby="li">
				<h3 id="li">Entre familles</h3>
				{#if d.familles.length && d.ligue}
					{#if d.ligue.classement.length}
						<ol class="papier pile serre">
							{#each d.ligue.classement as l (l.groupe)}<li class="ligue"><span class="chiffres">{l.rang}</span><strong>{nameOf(l.groupe)}</strong><span class="chiffres">{l.place} <span class="discret">sur 100, {l.jeux} jeu{l.jeux > 1 ? 'x' : ''}</span></span></li>{/each}
						</ol>
						{#each d.ligue.jeux as j (j.id)}
							<div class="papier"><h4>{j.nom}</h4><ol>{#each j.groupes as g (g.groupe)}<li class="ligue"><span class="chiffres">{g.rang}</span><span>{nameOf(g.groupe)}</span><b class="chiffres">{formatNumber(g.record)}</b></li>{/each}</ol></div>
						{/each}
					{:else}<p>Le classement apparaîtra dès que deux familles auront terminé une partie du même jeu.</p>{/if}
					{#if admin}<div class="rang">{#each d.familles as f (f.id)}<button class="btn" type="button" onclick={() => unlinkPlayer(f.id)}>Ne plus se comparer à {f.nom}</button>{/each}</div>{/if}
				{:else}<p>Reliez une autre famille pour comparer vos records, jeu par jeu.</p>{/if}
				{#if admin}<div><button class="btn" type="button" onclick={() => inviteTo('ligue')}>Inviter une autre famille</button></div>{/if}
			</section>

			<div class="rang">
				{#if confirming === 'quitter'}
					<p>{d.membres.length === 1 ? 'Vous êtes seul : le groupe et ses parties seront supprimés pour toujours.' : 'Les parties du groupe quitteront cet appareil.'}</p>
					<button class="btn danger" type="button" onclick={leaveGroup}>Quitter définitivement</button><button class="btn" type="button" onclick={() => (confirming = '')}>Rester</button>
				{:else}<button class="btn danger" type="button" onclick={() => (confirming = 'quitter')}>Quitter le groupe</button>{/if}
			</div>
		{/if}

		<div class="deux" id="creer">
			<form class="papier pile serre" onsubmit={createGroup}>
				<h2>Créer un groupe</h2>
				<div class="champ"><label for="nom">Nom du groupe</label><input id="nom" bind:value={name} maxlength="40" autocomplete="off" /></div>
				<div><button class="btn" type="submit">Créer le groupe</button></div>
			</form>
			<form class="papier pile serre" onsubmit={useCode}>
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
