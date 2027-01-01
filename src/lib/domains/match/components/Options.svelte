<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { roundName } from '#lib/domains/games/model/fields.ts';
	import { newPlayer } from '#lib/domains/players/model/appearance.ts';
	import type { Player } from '#lib/domains/players/model/player.ts';
	import { visibleCards } from '#lib/domains/players/services/duplicates.ts';
	import { downloadFile } from '#lib/shared/device.ts';
	import type { Share } from '#lib/shared/model/document.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import type { Match, Participant } from '../model/match.ts';
	import { changeNote, changeParticipants, changeShare, removeRound } from '../model/play.ts';
	import { fileName, matchCsv } from '../model/text.ts';
	import { isReceived } from '../services/list.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import VideoLink from '#lib/domains/games/components/VideoLink.svelte';

	let {
		match,
		onEdit,
		onClose
	}: {
		match: Match;
		onEdit: (f: (p: Match) => Match) => void;
		onClose: () => void;
	} = $props();

	let name = $state('');
	let error = $state('');
	let known = $state.raw<Player[]>([]);
	let confirming = $state(false);
	const noteMergeKey = newId();
	const f = $derived(match.feuille);
	const active = $derived(match.participants.filter((p) => !p.retire));
	const individual = $derived(f.mode === 'individuel');
	/** A friend's match: we correct it, they decide the rest. */
	const received = $derived(isReceived(match));
	const present = $derived(new Set(match.participants.flatMap((p) => [app.links?.alias[p.id] ?? p.id, ...p.joueurs.map((j) => app.links?.alias[j.id] ?? j.id)])));
	const available = $derived(known.filter((j) => !present.has(j.id)));

	$effect(() => {
		void app
			.store()
			.then((d) => d.list('joueur'))
			.then((l) => {
				known = visibleCards(l);
			});
	});

	function addParticipant(j: Player) {
		if (active.length >= f.joueurs.max) {
			error = `Cette feuille accepte ${f.joueurs.max} joueurs au plus.`;
			return;
		}
		const p: Participant = {
			id: j.id,
			nom: j.nom,
			couleur: j.couleur,
			symbole: j.symbole,
			joueurs: [{ id: j.id, nom: j.nom }]
		};
		error = '';
		onEdit((x) => changeParticipants(x, [...x.participants, p], `Ajout de ${j.nom}`));
		messages.say(`${j.nom} rejoint la partie.`);
	}
	async function add(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = name.trim();
		if (!trimmed) {
			error = 'Écrivez un nom, par exemple « Zoé ».';
			return;
		}
		const known = available.find((j) => j.nom.toLowerCase() === trimmed.toLowerCase());
		if (!known && match.participants.some((p) => p.nom.toLowerCase() === trimmed.toLowerCase())) {
			error = `« ${trimmed} » est déjà dans la partie.`;
			return;
		}
		if (active.length >= f.joueurs.max) {
			error = `Cette feuille accepte ${f.joueurs.max} joueurs au plus.`;
			return;
		}
		const j = known ?? newPlayer(trimmed, match.participants as unknown as Player[], newId(), received ? { type: 'compte', id: app.account!.id } : $state.snapshot(match.partage));
		if (!known) await (await app.store()).save('joueur', j);
		addParticipant(j);
		name = '';
	}
	function setRemoved(p: Participant, removed: boolean) {
		onEdit((x) =>
			changeParticipants(
				x,
				x.participants.map((y) => {
					if (y.id !== p.id) return y;
					const { retire: _, ...remaining } = y;
					return removed ? { ...remaining, retire: true } : remaining;
				}),
				`${removed ? 'Retrait' : 'Retour'} de ${p.nom}`
			)
		);
	}
	function chooseShare(value: string) {
		const p: Share =
			value === 'appareil'
				? { type: 'appareil' }
				: value === 'compte'
					? { type: 'compte', id: app.account?.id ?? '' }
					: { type: 'groupe', id: value };
		onEdit((x) => changeShare(x, p));
	}
	async function deleteMatch() {
		await (await app.store()).delete('partie', match.id);
		await goto(resolve('/historique'), { replaceState: true });
		messages.say(received ? 'Partie retirée de votre historique.' : 'Partie supprimée.');
	}
</script>

<VideoLink game={f} />

<section class="stack tight">
	<h3>Joueurs</h3>
	{#if individual}
		<ul class="stack tight">
			{#each match.participants as p (p.id)}
				<li class="who">
					<Token {...p} /><span>{p.nom}{p.retire ? ' (retiré)' : ''}</span>
					{#if p.retire}
						<button class="btn" type="button" aria-label="Remettre {p.nom} dans la partie" onclick={() => setRemoved(p, false)}>Remettre</button>
					{:else if active.length > 1}
						<button class="btn" type="button" aria-label="Retirer {p.nom} de la partie" onclick={() => setRemoved(p, true)}>Retirer</button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if available.length}
			<div class="line">
				{#each available.slice(0, 8) as j (j.id)}
					<button class="btn" type="button" aria-label="Ajouter {j.nom} à la partie" onclick={() => addParticipant(j)}><Token {...j} />{j.nom}</button>
				{/each}
			</div>
		{/if}
		<form class="addition" onsubmit={add}>
			<div class="field">
				<label for="opt-nom">Ajouter un joueur</label>
				<input id="opt-nom" bind:value={name} maxlength="40" autocomplete="off" aria-describedby={error ? 'opt-err' : undefined} aria-invalid={error ? 'true' : undefined} />
			</div>
			<button class="btn" type="submit">Ajouter</button>
		</form>
		{#if error}<p class="error" id="opt-err" role="alert">{error}</p>{/if}
		<p class="quiet">Un joueur retiré garde ses points, mais n'est plus classé.</p>
	{:else}
		<p class="quiet">Les équipes sont fixées au départ de la partie.</p>
	{/if}
</section>

<div class="field">
	<label for="note">Note</label>
	<textarea id="note" rows="2" maxlength="2000" value={match.note} oninput={(e) => { const v = e.currentTarget.value; onEdit((x) => changeNote(x, v, noteMergeKey)); }}></textarea>
</div>

<label class="check">
	<input type="checkbox" checked={app.keepAwake && 'wakeLock' in navigator} disabled={!('wakeLock' in navigator)} onchange={(e) => app.setSetting('keepAwake', e.currentTarget.checked)} />
	<span>Garder l'écran allumé{'wakeLock' in navigator ? '' : ' (non permis par ce navigateur)'}</span>
</label>

{#if received}<p>{shareName(match.partage)}. Vos corrections se voient chez tous ceux qui ont joué.</p>{:else if app.account}
	<div class="field">
		<label for="opt-partage">Enregistrer la partie dans</label>
		<select id="opt-partage" value={match.partage.type === 'groupe' ? match.partage.id : match.partage.type} onchange={(e) => chooseShare(e.currentTarget.value)}>
			{#if match.partage.type !== 'groupe'}<option value="appareil">{shareName({ type: 'appareil' })}</option>{/if}
			<option value="compte">{shareName({ type: 'compte', id: '' })}</option>
			{#each app.groups as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
		</select>
	</div>
{/if}

<div class="line">
	{#if match.manches > 1}
		<button class="btn" type="button" onclick={() => { onEdit(removeRound); onClose(); }}>Retirer {roundName(f, match.manches - 1).toLowerCase()}</button>
	{/if}
	<a class="btn" href={resolve(`/imprimer?partie=${match.id}`)}>Imprimer</a>
	<button class="btn" type="button" onclick={() => downloadFile(fileName(match), matchCsv(match), 'text/csv;charset=utf-8')}>Exporter en CSV</button>
</div>

{#if confirming}
	<div class="stack tight" role="alert">
		<p>{#if received}La partie disparaît de votre historique. Elle reste chez les autres, et dans vos statistiques.{:else}Supprimer cette partie efface ses scores pour toujours{match.partage.type === 'appareil' ? '' : ', sur tous les appareils, et chez les proches qui y ont joué'}.{/if}</p>
		<div class="line">
			<button class="btn" type="button" onclick={() => (confirming = false)}>Garder la partie</button>
			<button class="btn danger" type="button" onclick={deleteMatch}>{received ? 'Retirer' : 'Supprimer définitivement'}</button>
		</div>
	</div>
{:else}
	<div><button class="btn danger" type="button" onclick={() => (confirming = true)}>{received ? 'Retirer de mon historique' : 'Supprimer la partie'}</button></div>
{/if}

<style>
	.who {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 0.6rem;
		align-items: center;
		min-height: 3rem;
		overflow-wrap: anywhere;
	}
	.addition {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: end;
	}
</style>
