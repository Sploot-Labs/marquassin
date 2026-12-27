<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { app, messages } from '#lib/etat/app.svelte.ts';
	import { cartes, estRecue } from '#lib/etat/liens.ts';
	import { nomFichier, nomPartage, nouveauJoueur, telecharger } from '#lib/etat/outils.ts';
	import {
		changerNote,
		changerPartage,
		changerParticipants,
		nomManche,
		nouvelId,
		retirerManche
	} from '#lib/moteur/partie.ts';
	import { csv } from '#lib/moteur/textes.ts';
	import type { Joueur, Partage, Participant, Partie } from '#lib/moteur/types.ts';
	import Jeton from '#lib/composants/Jeton.svelte';
	import LienVideo from '#lib/composants/LienVideo.svelte';

	let {
		partie,
		modifier,
		fermer
	}: {
		partie: Partie;
		modifier: (f: (p: Partie) => Partie) => void;
		fermer: () => void;
	} = $props();

	let nom = $state('');
	let erreur = $state('');
	let connus = $state.raw<Joueur[]>([]);
	let confirmer = $state(false);
	const fusionNote = nouvelId();
	const f = $derived(partie.feuille);
	const actifs = $derived(partie.participants.filter((p) => !p.retire));
	const individuel = $derived(f.mode === 'individuel');
	/** La partie d'un proche : on la corrige, il décide du reste. */
	const recue = $derived(estRecue(partie));
	const presents = $derived(new Set(partie.participants.flatMap((p) => [app.liens?.alias[p.id] ?? p.id, ...p.joueurs.map((j) => app.liens?.alias[j.id] ?? j.id)])));
	const absents = $derived(connus.filter((j) => !presents.has(j.id)));

	$effect(() => {
		void app
			.depot()
			.then((d) => d.lister('joueur'))
			.then((l) => {
				connus = cartes(l);
			});
	});

	function inscrire(j: Joueur) {
		if (actifs.length >= f.joueurs.max) {
			erreur = `Cette feuille accepte ${f.joueurs.max} joueurs au plus.`;
			return;
		}
		const p: Participant = {
			id: j.id,
			nom: j.nom,
			couleur: j.couleur,
			symbole: j.symbole,
			joueurs: [{ id: j.id, nom: j.nom }]
		};
		erreur = '';
		modifier((x) => changerParticipants(x, [...x.participants, p], `Ajout de ${j.nom}`));
		messages.dire(`${j.nom} rejoint la partie.`);
	}
	async function ajouter(e: SubmitEvent) {
		e.preventDefault();
		const propre = nom.trim();
		if (!propre) {
			erreur = 'Écrivez un nom, par exemple « Zoé ».';
			return;
		}
		const connu = absents.find((j) => j.nom.toLowerCase() === propre.toLowerCase());
		if (!connu && partie.participants.some((p) => p.nom.toLowerCase() === propre.toLowerCase())) {
			erreur = `« ${propre} » est déjà dans la partie.`;
			return;
		}
		if (actifs.length >= f.joueurs.max) {
			erreur = `Cette feuille accepte ${f.joueurs.max} joueurs au plus.`;
			return;
		}
		const j = connu ?? nouveauJoueur(propre, partie.participants as unknown as Joueur[], nouvelId(), recue ? { type: 'compte', id: app.compte!.id } : $state.snapshot(partie.partage));
		if (!connu) await (await app.depot()).enregistrer('joueur', j);
		inscrire(j);
		nom = '';
	}
	function retirer(p: Participant, retire: boolean) {
		modifier((x) =>
			changerParticipants(
				x,
				x.participants.map((y) => {
					if (y.id !== p.id) return y;
					const { retire: _, ...reste } = y;
					return retire ? { ...reste, retire: true } : reste;
				}),
				`${retire ? 'Retrait' : 'Retour'} de ${p.nom}`
			)
		);
	}
	function partager(valeur: string) {
		const p: Partage =
			valeur === 'appareil'
				? { type: 'appareil' }
				: valeur === 'compte'
					? { type: 'compte', id: app.compte?.id ?? '' }
					: { type: 'groupe', id: valeur };
		modifier((x) => changerPartage(x, p));
	}
	async function supprimer() {
		await (await app.depot()).supprimer('partie', partie.id);
		await goto(resolve('/historique'), { replaceState: true });
		messages.dire(recue ? 'Partie retirée de votre historique.' : 'Partie supprimée.');
	}
</script>

<LienVideo jeu={f} />

<section class="pile serre">
	<h3>Joueurs</h3>
	{#if individuel}
		<ul class="pile serre">
			{#each partie.participants as p (p.id)}
				<li class="qui">
					<Jeton {...p} /><span>{p.nom}{p.retire ? ' (retiré)' : ''}</span>
					{#if p.retire}
						<button class="btn" type="button" aria-label="Remettre {p.nom} dans la partie" onclick={() => retirer(p, false)}>Remettre</button>
					{:else if actifs.length > 1}
						<button class="btn" type="button" aria-label="Retirer {p.nom} de la partie" onclick={() => retirer(p, true)}>Retirer</button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if absents.length}
			<div class="rang">
				{#each absents.slice(0, 8) as j (j.id)}
					<button class="btn" type="button" aria-label="Ajouter {j.nom} à la partie" onclick={() => inscrire(j)}><Jeton {...j} />{j.nom}</button>
				{/each}
			</div>
		{/if}
		<form class="ajout" onsubmit={ajouter}>
			<div class="champ">
				<label for="opt-nom">Ajouter un joueur</label>
				<input id="opt-nom" bind:value={nom} maxlength="40" autocomplete="off" aria-describedby={erreur ? 'opt-err' : undefined} aria-invalid={erreur ? 'true' : undefined} />
			</div>
			<button class="btn" type="submit">Ajouter</button>
		</form>
		{#if erreur}<p class="erreur" id="opt-err" role="alert">{erreur}</p>{/if}
		<p class="discret">Un joueur retiré garde ses points, mais n'est plus classé.</p>
	{:else}
		<p class="discret">Les équipes sont fixées au départ de la partie.</p>
	{/if}
</section>

<div class="champ">
	<label for="note">Note</label>
	<textarea id="note" rows="2" maxlength="2000" value={partie.note} oninput={(e) => { const v = e.currentTarget.value; modifier((x) => changerNote(x, v, fusionNote)); }}></textarea>
</div>

<label class="coche">
	<input type="checkbox" checked={app.ecranAllume && 'wakeLock' in navigator} disabled={!('wakeLock' in navigator)} onchange={(e) => app.regler('ecranAllume', e.currentTarget.checked)} />
	<span>Garder l'écran allumé{'wakeLock' in navigator ? '' : ' (non permis par ce navigateur)'}</span>
</label>

{#if recue}<p>{nomPartage(partie.partage)}. Vos corrections se voient chez tous ceux qui ont joué.</p>{:else if app.compte}
	<div class="champ">
		<label for="opt-partage">Enregistrer la partie dans</label>
		<select id="opt-partage" value={partie.partage.type === 'groupe' ? partie.partage.id : partie.partage.type} onchange={(e) => partager(e.currentTarget.value)}>
			{#if partie.partage.type !== 'groupe'}<option value="appareil">{nomPartage({ type: 'appareil' })}</option>{/if}
			<option value="compte">{nomPartage({ type: 'compte', id: '' })}</option>
			{#each app.groupes as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
		</select>
	</div>
{/if}

<div class="rang">
	{#if partie.manches > 1}
		<button class="btn" type="button" onclick={() => { modifier(retirerManche); fermer(); }}>Retirer {nomManche(f, partie.manches - 1).toLowerCase()}</button>
	{/if}
	<a class="btn" href={resolve(`/imprimer?partie=${partie.id}`)}>Imprimer</a>
	<button class="btn" type="button" onclick={() => telecharger(nomFichier(partie), csv(partie), 'text/csv;charset=utf-8')}>Exporter en CSV</button>
</div>

{#if confirmer}
	<div class="pile serre" role="alert">
		<p>{#if recue}La partie disparaît de votre historique. Elle reste chez les autres, et dans vos statistiques.{:else}Supprimer cette partie efface ses scores pour toujours{partie.partage.type === 'appareil' ? '' : ', sur tous les appareils, et chez les proches qui y ont joué'}.{/if}</p>
		<div class="rang">
			<button class="btn" type="button" onclick={() => (confirmer = false)}>Garder la partie</button>
			<button class="btn danger" type="button" onclick={supprimer}>{recue ? 'Retirer' : 'Supprimer définitivement'}</button>
		</div>
	</div>
{:else}
	<div><button class="btn danger" type="button" onclick={() => (confirmer = true)}>{recue ? 'Retirer de mon historique' : 'Supprimer la partie'}</button></div>
{/if}

<style>
	.qui {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 0.6rem;
		align-items: center;
		min-height: 3rem;
		overflow-wrap: anywhere;
	}
	.ajout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: end;
	}
</style>
