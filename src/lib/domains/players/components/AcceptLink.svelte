<script lang="ts">
	import { onMount } from 'svelte';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { joinNames, sameName } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { newPlayer } from '../model/appearance.ts';
	import type { Links } from '../model/links.ts';
	import type { Player } from '../model/player.ts';
	import { addToAccount, saveLinks } from '../services/links.ts';
	import Token from './Token.svelte';

	/** Accept an invitation with one button. Identical first names are matched, « corriger » shows the detail. */
	let { invite, onDone }: { invite: { code: string } | { id: string }; onDone: () => void } = $props();

	interface Invitation {
		from: string;
		target: string | null;
		players: { id: string; name: string; color: string; symbol: string }[];
		alsoLinked: string[];
		/** The person who invites, then me, as the other one sees them. */
		faces: ({ color: string; symbol: string } | null)[];
		me: string | null;
	}
	const NEW = '+';
	const id = $props.id();
	let invitation = $state.raw<Invitation | null>(null);
	let players = $state.raw<Player[]>([]);
	/** `from`, `me`, then the id of each shared player. */
	let choice = $state<Record<string, string>>({});
	let adjusting = $state(false);
	let error = $state('');
	let busy = $state(false);

	const lines = $derived(
		invitation
			? [
					...(invitation.target === null
						? []
						: [
								{ key: 'from', text: `${invitation.from} est`, name: invitation.from, alsoKnownAs: '', canSkip: false },
								...(invitation.me ? [] : [{ key: 'me', text: 'Vous êtes', name: app.account?.name ?? '', alsoKnownAs: invitation.target, canSkip: false }])
							]),
					...invitation.players.map((j) => ({ key: j.id, text: `${j.name} est`, name: j.name, alsoKnownAs: '', canSkip: true }))
				]
			: []
	);
	const followed = $derived((invitation?.players ?? []).filter((j) => choice[j.id]).map((j) => j.name));
	const added = $derived(lines.filter((l) => choice[l.key] === NEW).map((l) => l.name));
	const loadPlayers = async () =>
		(players = (await (await app.store()).list('player'))
			.filter((j) => !app.links?.alias[j.id] && !app.links?.cards[j.id]?.account)
			.sort((a, b) => a.name.localeCompare(b.name, 'fr')));

	onMount(async () => {
		try {
			const [i] = await Promise.all([callApi<Invitation>('POST', '/links/read', invite), loadPlayers()]);
			invitation = i;
			const taken = new Set([i.me]);
			for (const l of lines) {
				const j = players.find((x) => !taken.has(x.id) && (sameName(x.name, l.name) || sameName(x.name, l.alsoKnownAs)));
				choice[l.key] = j?.id ?? NEW;
				if (j) taken.add(j.id);
			}
		} catch (e) {
			error = errorText(e);
		}
	});
	async function accept(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		busy = true;
		error = '';
		try {
			const chosen = Object.values(choice).filter((x) => x && x !== NEW);
			if (new Set(chosen).size < chosen.length) throw new Error('Choisissez un joueur différent pour chaque personne.');
			const store = await app.store();
			for (const l of lines)
				if (choice[l.key] === NEW) {
					const j = newPlayer(l.name.slice(0, 40), players, newId(), { type: 'account', id: app.account!.id });
					await store.save('player', j);
					players = [...players, j];
					choice[l.key] = j.id;
				}
			await addToAccount(players.filter((j) => Object.values(choice).includes(j.id)));
			const { from, me, ...others } = choice;
			await saveLinks(await callApi<Links>('POST', '/links/accept', { ...invite, from, me, players: others }));
			messages.say(invitation!.target === null ? 'Joueur partagé.' : `Vous êtes relié à ${invitation!.from}.`);
			onDone();
		} catch (x) {
			error = errorText(x);
		} finally {
			busy = false;
		}
	}
	async function dismiss() {
		if ('id' in invite)
			try {
				await saveLinks(await callApi<Links>('POST', '/links/ignore', invite));
			} catch (x) {
				error = errorText(x);
				return;
			}
		onDone();
	}
</script>

{#if invitation}
	{const i = $derived(invitation)}
	<form class="stack" onsubmit={accept}>
		<div class="head">
			<div class="duo">
				{#if i.target === null}
					{#each i.players as j (j.id)}<Token {...j} large />{/each}
				{:else}
					{#each i.faces ?? [] as v, n (n)}{#if v}<Token color={v.color} symbol={v.symbol} large />{/if}{/each}
				{/if}
			</div>
			<h2>{i.target === null ? `${i.from} partage un joueur avec vous` : `${i.from} vous invite`}</h2>
			{#if !adjusting}
				<p>
					{#if i.target !== null}Vous êtes <strong>{i.target}</strong>.{/if}
					{#if followed.length}{' '}Vous suivrez <strong>{joinNames(followed)}</strong> ensemble.{/if}
				</p>
				{#if added.length}<p class="quiet">{added.length > 1 ? 'Nouveaux dans votre liste' : 'Nouveau dans votre liste'} : {joinNames(added)}.</p>{/if}
			{/if}
		</div>
		{#if adjusting}
			{#each lines as l (l.key)}
				<div class="field">
					<label for="{id}-{l.key}">{l.text}</label>
					<select id="{id}-{l.key}" bind:value={choice[l.key]}>
						<option value={NEW}>{l.name}, à ajouter à ma liste</option>
						{#each players.filter((j) => j.id !== i.me) as j (j.id)}<option value={j.id}>{j.name}, déjà dans ma liste</option>{/each}
						{#if l.canSkip}<option value="">Ne pas suivre</option>{/if}
					</select>
				</div>
			{/each}
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<button class="btn primary" type="submit" aria-disabled={busy}>{busy ? 'Un instant' : "C'est bon"}</button>
		<div class="line next-part">
			{#if !adjusting}<button class="btn" type="button" onclick={() => (adjusting = true)}>Ce n'est pas ça, corriger</button>{/if}
			<button class="btn" type="button" onclick={dismiss}>Ignorer</button>
		</div>
		{#if i.target !== null}
			<p class="quiet">Chacun retrouvera les parties où il a joué, et verra les statistiques de l'autre, même pour les parties jouées sans lui. Les autres joueurs n'y sont jamais nommés.</p>
			{#if i.alsoLinked.length}<p class="quiet">Vous serez aussi relié à {joinNames(i.alsoLinked)}, qui {i.alsoLinked.length > 1 ? 'suivent' : 'suit'} déjà vos parties.</p>{/if}
		{:else}<p class="quiet">Vous compterez ses parties ensemble. Il ou elle n'a pas besoin de compte.</p>{/if}
	</form>
{:else if error}
	<p class="error" role="alert">{error}</p>
	<div><button class="btn" type="button" onclick={onDone}>Voir mes joueurs</button></div>
{:else}
	<p>Lecture de l'invitation…</p>
{/if}

<style>
	.head {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.duo {
		display: flex;
	}
	.duo :global(.token) {
		font-size: 2.75rem;
	}
	.duo :global(.token + .token) {
		margin-left: -0.35em;
		box-shadow: 0 0 0 4px var(--paper);
	}
	.next-part {
		justify-content: center;
	}
</style>
