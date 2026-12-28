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
		de: string;
		cible: string | null;
		joueurs: { id: string; nom: string; couleur: string; symbole: string }[];
		aussi: string[];
		/** The person who invites, then me, as the other one sees them. */
		visages: ({ couleur: string; symbole: string } | null)[];
		moi: string | null;
	}
	const NEW = '+';
	const id = $props.id();
	let invitation = $state.raw<Invitation | null>(null);
	let players = $state.raw<Player[]>([]);
	/** `de`, `moi`, then the id of each shared player. */
	let choice = $state<Record<string, string>>({});
	let adjusting = $state(false);
	let error = $state('');
	let busy = $state(false);

	const lines = $derived(
		invitation
			? [
					...(invitation.cible === null
						? []
						: [
								{ key: 'de', text: `${invitation.de} est`, name: invitation.de, alsoKnownAs: '', canSkip: false },
								...(invitation.moi ? [] : [{ key: 'moi', text: 'Vous êtes', name: app.account?.nom ?? '', alsoKnownAs: invitation.cible, canSkip: false }])
							]),
					...invitation.joueurs.map((j) => ({ key: j.id, text: `${j.nom} est`, name: j.nom, alsoKnownAs: '', canSkip: true }))
				]
			: []
	);
	const followed = $derived((invitation?.joueurs ?? []).filter((j) => choice[j.id]).map((j) => j.nom));
	const added = $derived(lines.filter((l) => choice[l.key] === NEW).map((l) => l.name));
	const loadPlayers = async () =>
		(players = (await (await app.store()).list('joueur'))
			.filter((j) => !app.links?.alias[j.id] && !app.links?.fiches[j.id]?.compte)
			.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));

	onMount(async () => {
		try {
			const [i] = await Promise.all([callApi<Invitation>('POST', '/liens/lire', invite), loadPlayers()]);
			invitation = i;
			const taken = new Set([i.moi]);
			for (const l of lines) {
				const j = players.find((x) => !taken.has(x.id) && (sameName(x.nom, l.name) || sameName(x.nom, l.alsoKnownAs)));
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
					const j = newPlayer(l.name.slice(0, 40), players, newId(), { type: 'compte', id: app.account!.id });
					await store.save('joueur', j);
					players = [...players, j];
					choice[l.key] = j.id;
				}
			await addToAccount(players.filter((j) => Object.values(choice).includes(j.id)));
			const { de: from, moi: me, ...others } = choice;
			await saveLinks(await callApi<Links>('POST', '/liens/accepter', { ...invite, de: from, moi: me, joueurs: others }));
			messages.say(invitation!.cible === null ? 'Joueur partagé.' : `Vous êtes relié à ${invitation!.de}.`);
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
				await saveLinks(await callApi<Links>('POST', '/liens/ignorer', invite));
			} catch (x) {
				error = errorText(x);
				return;
			}
		onDone();
	}
</script>

{#if invitation}
	{const i = $derived(invitation)}
	<form class="pile" onsubmit={accept}>
		<div class="tete">
			<div class="duo">
				{#if i.cible === null}
					{#each i.joueurs as j (j.id)}<Token {...j} large />{/each}
				{:else}
					{#each i.visages ?? [] as v, n (n)}{#if v}<Token couleur={v.couleur} symbole={v.symbole} large />{/if}{/each}
				{/if}
			</div>
			<h2>{i.cible === null ? `${i.de} partage un joueur avec vous` : `${i.de} vous invite`}</h2>
			{#if !adjusting}
				<p>
					{#if i.cible !== null}Vous êtes <strong>{i.cible}</strong>.{/if}
					{#if followed.length}{' '}Vous suivrez <strong>{joinNames(followed)}</strong> ensemble.{/if}
				</p>
				{#if added.length}<p class="discret">{added.length > 1 ? 'Nouveaux dans votre liste' : 'Nouveau dans votre liste'} : {joinNames(added)}.</p>{/if}
			{/if}
		</div>
		{#if adjusting}
			{#each lines as l (l.key)}
				<div class="champ">
					<label for="{id}-{l.key}">{l.text}</label>
					<select id="{id}-{l.key}" bind:value={choice[l.key]}>
						<option value={NEW}>{l.name}, à ajouter à ma liste</option>
						{#each players.filter((j) => j.id !== i.moi) as j (j.id)}<option value={j.id}>{j.nom}, déjà dans ma liste</option>{/each}
						{#if l.canSkip}<option value="">Ne pas suivre</option>{/if}
					</select>
				</div>
			{/each}
		{/if}
		{#if error}<p class="erreur" role="alert">{error}</p>{/if}
		<button class="btn principal" type="submit" aria-disabled={busy}>{busy ? 'Un instant' : "C'est bon"}</button>
		<div class="rang suite">
			{#if !adjusting}<button class="btn" type="button" onclick={() => (adjusting = true)}>Ce n'est pas ça, corriger</button>{/if}
			<button class="btn" type="button" onclick={dismiss}>Ignorer</button>
		</div>
		{#if i.cible !== null}
			<p class="discret">Chacun retrouvera les parties où il a joué, et verra les statistiques de l'autre, même pour les parties jouées sans lui. Les autres joueurs n'y sont jamais nommés.</p>
			{#if i.aussi.length}<p class="discret">Vous serez aussi relié à {joinNames(i.aussi)}, qui {i.aussi.length > 1 ? 'suivent' : 'suit'} déjà vos parties.</p>{/if}
		{:else}<p class="discret">Vous compterez ses parties ensemble. Il ou elle n'a pas besoin de compte.</p>{/if}
	</form>
{:else if error}
	<p class="erreur" role="alert">{error}</p>
	<div><button class="btn" type="button" onclick={onDone}>Voir mes joueurs</button></div>
{:else}
	<p>Lecture de l'invitation…</p>
{/if}

<style>
	.tete {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.duo {
		display: flex;
	}
	.duo :global(.jeton) {
		font-size: 2.75rem;
	}
	.duo :global(.jeton + .jeton) {
		margin-left: -0.35em;
		box-shadow: 0 0 0 4px var(--papier);
	}
	.suite {
		justify-content: center;
	}
</style>
