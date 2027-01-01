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
		group: Group;
		members: { id: string; name: string; role: string }[];
		families: { id: string; name: string }[];
		ranking: Statistics;
		league: League | null;
	}
	let ready = $state(false);
	let chosen = $state('');
	let detail = $state.raw<GroupDetail | null>(null);
	let players = $state.raw<Player[]>([]);
	let error = $state('');
	let name = $state('');
	let code = $state('');
	let partnerId = $state('');
	let parsed = $state<{ usage: string; group: string } | null>(null);
	let invitation = $state<{ code: string; usage: string } | null>(null);
	let confirming = $state('');

	const admin = $derived(detail?.group.role === 'admin');
	const managed = $derived(app.groups.filter((g) => g.role === 'admin'));
	const inGroup = $derived(players.filter((j) => j.share.type === 'group' && j.share.id === chosen));
	const cardOf = (id: string) => app.links?.alias[id] ?? id;
	const otherCards = $derived(visibleCards(players).filter((j) => !inGroup.some((x) => cardOf(x.id) === j.id)));
	/** Until we said who we are in this group. */
	const unknownSelf = $derived(Boolean(app.links) && !inGroup.some((j) => cardOf(j.id) === app.links?.me));
	const unlinked = $derived(inGroup.filter((j) => !app.links?.cards[j.id]?.account));
	const nameOf = (id: string) => (id === detail?.group.id ? detail.group.name : (detail?.families.find((f) => f.id === id)?.name ?? 'Groupe'));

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
			players = (await (await app.store()).list('player')).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
			detail = await callApi<GroupDetail>('GET', `/groups/${id}`);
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
			const d = await callApi<{ id: string; groups: Group[] }>('POST', '/groups', { name });
			await app.setSetting('groups', d.groups);
			name = '';
			await openGroup(d.id);
		});
	};
	const useCode = (e?: SubmitEvent) => {
		e?.preventDefault();
		return attempt(async () => {
			parsed = await callApi('POST', '/invitations/read', { code });
			partnerId = managed[0]?.id ?? '';
		});
	};
	const acceptInvitation = () =>
		attempt(async () => {
			const d = await callApi<{ group: string; groups: Group[] }>('POST', '/invitations/accept', { code, with: partnerId });
			await app.setSetting('groups', d.groups);
			parsed = null;
			code = '';
			history.replaceState(history.state, '', location.pathname);
			await openGroup(d.group);
		});
	const inviteTo = (usage: 'member' | 'league') =>
		attempt(async () => {
			invitation = { usage, ...(await callApi<{ code: string }>('POST', `/groups/${chosen}/invitations`, { usage })) };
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
			const d = await callApi<{ groups: Group[] }>('DELETE', `/groups/${chosen}/members/${app.account!.id}`);
			await app.setSetting('groups', d.groups);
			await openGroup(d.groups[0]?.id ?? '');
			messages.say('Vous avez quitté le groupe.');
		});
	const removeMember = (id: string) =>
		attempt(async () => {
			await callApi('DELETE', `/groups/${chosen}/members/${id}`);
			await openGroup(chosen);
		});
	const unlinkPlayer = (id: string) =>
		attempt(async () => {
			await callApi('DELETE', `/groups/${chosen}/families/${id}`);
			await openGroup(chosen);
		});
	const reload = async () => (players = (await (await app.store()).list('player')).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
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
			await saveLinks(await callApi<Links>('POST', '/links/group', { group: chosen, player: j.id }));
		});
	const markMe = (j: Player | null) =>
		once(async () => {
			const store = await app.store();
			let me = j?.id ?? app.links?.me;
			if (!me) {
				const n = newPlayer(app.account!.name, players, newId(), { type: 'group', id: chosen });
				await store.save('player', n);
				await addToAccount([]);
				me = n.id;
			} else if (!j) await callApi('POST', '/links/group', { group: chosen, player: me });
			await saveLinks(await callApi<Links>('POST', '/links/me', { player: me }));
			messages.say(`Vous jouez dans ${detail!.group.name}.`);
		});
</script>

<svelte:head><title>{detail ? `Groupe ${detail.group.name}` : 'Famille et amis'}, Marquassin</title></svelte:head>
<div class="stack screen wide">
	<div><a class="btn" href={resolve('/joueurs')}>Mes joueurs</a></div>
	<h1>Famille et amis</h1>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	{#if ready && !app.account}
		<p>Un groupe réunit une famille ou des amis : parties, joueurs, feuilles et classement sont communs. Il faut un compte pour en créer un ou en rejoindre un.{#if code} Votre invitation sera à rouvrir ensuite, gardez son lien.{/if}</p>
		<div><a class="btn primary" href={resolve('/compte')}>Créer un compte ou se connecter</a></div>
	{:else if ready}
		{#if parsed}
			<section class="paper stack tight" aria-labelledby="inv">
				<h2 id="inv">Invitation de {parsed.group}</h2>
				{#if parsed.usage === 'member'}
					<p>Vous verrez les parties et les joueurs du groupe. Ses membres verront votre nom et les parties que vous y enregistrez.</p>
				{:else}
					<p>Les deux familles compareront leurs records par jeu. Aucun nom de joueur n'est montré à l'autre.</p>
					{#if managed.length}
						<div class="field"><label for="avec">Comparer avec</label><select id="avec" bind:value={partnerId}>{#each managed as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select></div>
					{:else}<p>Créez d'abord votre propre groupe, puis rouvrez cette invitation.</p>{/if}
				{/if}
				<div class="line">
					{#if parsed.usage === 'member' || managed.length}<button class="btn primary" type="button" onclick={acceptInvitation}>Accepter</button>{/if}
					<button class="btn" type="button" onclick={() => { parsed = null; code = ''; void openGroup(app.groups[0]?.id ?? ''); }}>Ignorer</button>
				</div>
			</section>
		{/if}

		{#if app.groups.length > 1}
			<div class="field"><label for="g">Groupe</label><select id="g" value={chosen} onchange={(e) => openGroup(e.currentTarget.value)}>{#each app.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select></div>
		{/if}

		{#if detail}
			{const d = $derived(detail)}
			<h2 class="name">{d.group.name}</h2>
			{#if unknownSelf}
				<section class="paper stack tight" aria-labelledby="qui">
					<h3 id="qui">Qui êtes-vous dans ce groupe ?</h3>
					<p>Touchez votre nom : ses parties seront les vôtres. Vous serez relié aux membres qui se sont aussi reconnus, et chacun verra les statistiques de l'autre et les parties jouées ensemble.</p>
					<div class="line">
						{#each unlinked as j (j.id)}<button class="btn" type="button" aria-label="Je suis {j.name}" onclick={() => markMe(j)}><Token {...j} />{j.name}</button>{/each}
						<button class="btn" type="button" onclick={() => markMe(null)}>{unlinked.length ? 'Pas dans la liste, m\'ajouter' : 'M\'ajouter'}</button>
					</div>
				</section>
			{/if}
			<section class="stack tight" aria-labelledby="cl">
				<h3 id="cl">Classement du groupe</h3>
				{#if d.ranking.players.length}
					<Ranking lines={d.ranking.players} caption="Classement de {d.group.name}, sur {d.ranking.matches} partie{d.ranking.matches > 1 ? 's' : ''}" />
					<ul class="records">
						{#each d.ranking.games as j (j.id)}
							{#if j.record}<li class="paper"><strong>{j.name}</strong><span>Record de {j.record.players.join(', ')} : <b class="digits">{formatNumber(j.record.score)}</b></span></li>{/if}
						{/each}
					</ul>
				{:else}
					<p>Aucune partie terminée. En commençant une partie, choisissez « Groupe {d.group.name} » pour l'enregistrer ici.</p>
				{/if}
			</section>

			<section class="paper stack tight" aria-labelledby="me">
				<h3 id="me">Membres</h3>
				<ul class="stack tight">
					{#each d.members as m (m.id)}
						<li class="line between"><span>{m.name}{m.role === 'admin' ? ', responsable' : ''}</span>
							{#if admin && m.id !== app.account?.id}
								{#if confirming === m.id}<button class="btn danger" type="button" onclick={() => removeMember(m.id)}>Confirmer le retrait de {m.name}</button>
								{:else}<button class="btn" type="button" aria-label="Retirer {m.name} du groupe" onclick={() => (confirming = m.id)}>Retirer</button>{/if}
							{/if}
						</li>
					{/each}
				</ul>
				{#if admin}<div><button class="btn" type="button" onclick={() => inviteTo('member')}>Inviter quelqu'un</button></div>{/if}
			</section>

			{#if invitation}
				<section class="paper stack tight" role="alert">
					<h3>{invitation.usage === 'league' ? 'Code pour une autre famille' : `Code pour rejoindre ${d.group.name}`}</h3>
					<p class="code">{invitation.code}</p>
					<p>Valable 7 jours. Quiconque l'a peut {invitation.usage === 'league' ? 'se comparer à votre groupe' : 'rejoindre le groupe et voir ses parties'}.</p>
					<div><button class="btn primary" type="button" onclick={shareInvitation}>Partager le lien</button></div>
				</section>
			{/if}
			<section class="paper stack tight" aria-labelledby="jo">
				<h3 id="jo">Joueurs du groupe</h3>
				<p class="quiet">Un joueur n'a pas besoin de compte. Les enfants peuvent figurer sous un pseudonyme.</p>
				<ul class="line">{#each inGroup as j (j.id)}<li class="line player"><Token {...j} />{j.name}</li>{:else}<li>Aucun pour l'instant.</li>{/each}</ul>
				{#if otherCards.length}
					<div class="line">{#each otherCards as j (j.id)}<button class="btn" type="button" aria-label="Ajouter {j.name} au groupe" onclick={() => addPlayer(j)}><Token {...j} />Ajouter {j.name}</button>{/each}</div>
				{/if}
			</section>

			<section class="stack tight" aria-labelledby="li">
				<h3 id="li">Entre familles</h3>
				{#if d.families.length && d.league}
					{#if d.league.ranking.length}
						<ol class="paper stack tight">
							{#each d.league.ranking as l (l.group)}<li class="league"><span class="digits">{l.rank}</span><strong>{nameOf(l.group)}</strong><span class="digits">{l.place} <span class="quiet">sur 100, {l.games} jeu{l.games > 1 ? 'x' : ''}</span></span></li>{/each}
						</ol>
						{#each d.league.games as j (j.id)}
							<div class="paper"><h4>{j.name}</h4><ol>{#each j.groups as g (g.group)}<li class="league"><span class="digits">{g.rank}</span><span>{nameOf(g.group)}</span><b class="digits">{formatNumber(g.record)}</b></li>{/each}</ol></div>
						{/each}
					{:else}<p>Le classement apparaîtra dès que deux familles auront terminé une partie du même jeu.</p>{/if}
					{#if admin}<div class="line">{#each d.families as f (f.id)}<button class="btn" type="button" onclick={() => unlinkPlayer(f.id)}>Ne plus se comparer à {f.name}</button>{/each}</div>{/if}
				{:else}<p>Reliez une autre famille pour comparer vos records, jeu par jeu.</p>{/if}
				{#if admin}<div><button class="btn" type="button" onclick={() => inviteTo('league')}>Inviter une autre famille</button></div>{/if}
			</section>

			<div class="line">
				{#if confirming === 'quitter'}
					<p>{d.members.length === 1 ? 'Vous êtes seul : le groupe et ses parties seront supprimés pour toujours.' : 'Les parties du groupe quitteront cet appareil.'}</p>
					<button class="btn danger" type="button" onclick={leaveGroup}>Quitter définitivement</button><button class="btn" type="button" onclick={() => (confirming = '')}>Rester</button>
				{:else}<button class="btn danger" type="button" onclick={() => (confirming = 'quitter')}>Quitter le groupe</button>{/if}
			</div>
		{/if}

		<div class="two" id="creer">
			<form class="paper stack tight" onsubmit={createGroup}>
				<h2>Créer un groupe</h2>
				<div class="field"><label for="nom">Nom du groupe</label><input id="nom" bind:value={name} maxlength="40" autocomplete="off" /></div>
				<div><button class="btn" type="submit">Créer le groupe</button></div>
			</form>
			<form class="paper stack tight" onsubmit={useCode}>
				<h2>J'ai une invitation</h2>
				<div class="field"><label for="code">Code d'invitation</label><input id="code" bind:value={code} autocomplete="off" autocapitalize="characters" spellcheck="false" /></div>
				<div><button class="btn" type="submit">Voir l'invitation</button></div>
			</form>
		</div>
	{/if}
</div>

<style>
	.wide {
		max-width: 56rem;
	}
	.name {
		font-size: 1.6rem;
	}
	.records,
	.two {
		display: grid;
		gap: 0.5rem;
		grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
	}
	.records li {
		display: grid;
	}
	.player {
		min-height: 2.5rem;
		padding-right: 0.75rem;
	}
	.between {
		justify-content: space-between;
		min-height: 3rem;
	}
	.league {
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
