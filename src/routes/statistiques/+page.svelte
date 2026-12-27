<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { app, ecouterDocuments } from '#lib/etat/app.svelte.ts';
	import { listerParties } from '#lib/etat/liens.ts';
	import { ecrireDate } from '#lib/etat/outils.ts';
	import { statistiques } from '#lib/moteur/stats.ts';
	import { ecrireNombre, enumerer } from '#lib/moteur/textes.ts';
	import type { Partie } from '#lib/moteur/types.ts';
	import { catalogue } from '#lib/jeux/index.ts';
	import Embleme from '#lib/composants/Embleme.svelte';
	import Classement from '#lib/composants/Classement.svelte';

	let parties = $state.raw<Partie[] | null>(null);
	let jeu = $state('');
	let joueur = $state('');
	const charger = async () => {
		parties = await listerParties();
	};
	onMount(() => {
		charger().catch(console.error);
		return ecouterDocuments((t) => t === 'partie' && void charger());
	});
	const tout = $derived(statistiques(parties ?? []));
	const choisies = $derived(
		(parties ?? []).filter(
			(p) =>
				(!jeu || p.feuille.id === jeu) &&
				(!joueur || p.participants.some((x) => !x.retire && x.joueurs.some((j) => j.id === joueur)))
		)
	);
	const s = $derived(statistiques(choisies));
	/** L'apparence la plus récente de chacun. */
	const apparences = $derived(
		new Map(
			(parties ?? [])
				.toSorted((a, b) => a.creeLe - b.creeLe)
				.flatMap((p) => p.participants.filter((x) => x.joueurs.length === 1).map((x) => [x.joueurs[0]!.id, { couleur: x.couleur, symbole: x.symbole }] as const))
		)
	);
	const nomJoueur = $derived(tout.joueurs.find((j) => j.id === joueur)?.nom);
</script>

<svelte:head><title>Statistiques, Marquassin</title></svelte:head>
<div class="pile ecran">
	<h1>Statistiques</h1>
	{#if app.liens?.proches.length}<p>Ces chiffres viennent des parties que vous pouvez ouvrir. Pour toutes celles d'un proche, touchez sa carte dans Joueurs.</p>{/if}
	{#if tout.parties}
		<div class="rang">
			<div class="champ dedans">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={jeu}>
					<option value="">Tous</option>
					{#each tout.jeux as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
			<div class="champ dedans">
				<label for="joueur">Avec</label>
				<select id="joueur" bind:value={joueur}>
					<option value="">Tout le monde</option>
					{#each tout.joueurs as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
		</div>
		<p role="status">{s.parties} partie{s.parties > 1 ? 's' : ''} terminée{s.parties > 1 ? 's' : ''}{nomJoueur ? ` avec ${nomJoueur}` : ''}.</p>
		{#if s.parties}
			<section class="pile serre" aria-labelledby="qui">
				<h2 id="qui">Par joueur</h2>
				<Classement lignes={s.joueurs} legende="Classement des joueurs" {apparences} />
			</section>
			<section class="pile serre" aria-labelledby="jeux">
				<h2 id="jeux">Par jeu</h2>
				<ul class="jeux">
					{#each s.jeux as j (j.id)}
						<li class="papier">
							{const e = $derived(catalogue.find((x) => x.id === j.id))}
							<div class="titre">
								<span class="vignette" data-ambiance={e?.ambiance ?? 'table'} data-jeu={j.id}><Embleme jeu={j.id} symbole={e?.symbole ?? 'crayon'} /></span>
								<h3>{j.nom}</h3>
							</div>
							<dl>
								<div><dt>Parties</dt><dd class="chiffres">{j.parties}</dd></div>
								<div><dt>Score moyen</dt><dd class="chiffres">{j.moyenne === null ? 'aucun' : ecrireNombre(j.moyenne)}</dd></div>
								<div><dt>Record{j.sens === 'plus-bas' ? ' (le plus bas)' : ''}</dt><dd class="chiffres">{j.record ? ecrireNombre(j.record.score) : 'aucun'}</dd></div>
							</dl>
							{#if j.record}<p class="discret">Par {enumerer(j.record.joueurs)}, {ecrireDate(j.record.le)}</p>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}<p>Aucune partie ne correspond. Changez le jeu ou le joueur.</p>{/if}
	{:else if parties}
		<p>Terminez une première partie pour voir apparaître les records et le classement.</p>
		<div><a class="btn principal" href={resolve('/')}>Choisir un jeu</a></div>
	{:else}<p>Lecture des parties…</p>{/if}
</div>

<style>
	.rang .champ {
		flex: 1 1 9rem;
		max-width: 18rem;
	}
	.jeux {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
	}
	.titre {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	dl {
		margin: 0.75rem 0 0.5rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 750;
	}
</style>
