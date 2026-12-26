<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { ambianceDe, catalogue, entree, normaliser, type EntreeCatalogue } from '#lib/jeux/index.ts';
	import { app, ecouterDocuments, local } from '#lib/etat/app.svelte.ts';
	import { rejouerPartie } from '#lib/etat/outils.ts';
	import { nomManche } from '#lib/moteur/partie.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Partie } from '#lib/moteur/types.ts';
	import Couverture from '#lib/composants/Couverture.svelte';
	import Embleme from '#lib/composants/Embleme.svelte';
	import Icone from '#lib/composants/Icone.svelte';
	import Installer from '#lib/composants/Installer.svelte';
	import LigneJeu from '#lib/composants/LigneJeu.svelte';
	import Marcassin from '#lib/composants/Marcassin.svelte';

	let parties = $state.raw<Partie[]>([]);
	let perso = $state.raw<EntreeCatalogue[]>([]);
	let recherche = $state('');
	let nombre = $state(0);
	let tri = $state<'tous' | 'favoris' | 'recents'>('tous');

	const enCours = $derived(parties.filter((p) => p.statut === 'en-cours'));
	const derniere = $derived(parties.find((p) => p.statut === 'terminee'));
	const recents = $derived([...new Set(parties.map((p) => p.feuille.id))].slice(0, 8));

	const jeux = $derived.by(() => {
		const mots = normaliser(recherche).split(' ').filter(Boolean);
		const connus = new Set(catalogue.map((j) => j.id));
		const liste = [...catalogue, ...perso.filter((p) => !connus.has(p.id))].filter((j) => {
			const texte = normaliser([j.nom, ...j.motsCles].join(' '));
			return (
				mots.every((m) => texte.includes(m)) &&
				(!nombre || (j.joueurs.min <= nombre && nombre <= j.joueurs.max)) &&
				(tri !== 'favoris' || app.favoris.includes(j.id)) &&
				(tri !== 'recents' || recents.includes(j.id))
			);
		});
		return tri === 'recents'
			? liste.sort((a, b) => recents.indexOf(a.id) - recents.indexOf(b.id))
			: liste;
	});

	async function charger() {
		const depot = await app.depot();
		const [p, f] = await Promise.all([depot.lister('partie'), depot.lister('feuille')]);
		parties = p;
		perso = f.map((x) => entree(x.feuille));
		local(
			'accueil',
			[p.some((x) => x.statut === 'en-cours') && 'reprise', p.some((x) => x.statut === 'terminee') && 'rejouer']
				.filter(Boolean)
				.join(' ')
		);
	}
	onMount(() => {
		charger().catch(console.error);
		return ecouterDocuments(() => void charger());
	});

	const noms = (p: Partie) => enumerer(p.participants.filter((x) => !x.retire).map((x) => x.nom));
</script>

<svelte:head><title>Jouer, Marquassin</title></svelte:head>

<div class="pile ecran">
	<h1>À quoi jouez-vous ?</h1>

	<div class="suite">
	<div class="reprendre">
		{#if enCours[0]}
			{const p = $derived(enCours[0])}
			<a class="ardoise" data-ambiance={ambianceDe(p.feuille)} data-jeu={p.feuille.id} href={resolve(`/partie?id=${p.id}`)}>
				<span class="boite"><Couverture jeu={p.feuille.id} symbole={p.feuille.symbole} /></span>
				<span class="texte">
					<strong>Reprendre {p.feuille.nom}</strong>
					<span class="deux-lignes">{noms(p)}</span>
					<span class="une-ligne craie-2">
						{#if enCours.length > 1}
							{nomManche(p.feuille, p.position.manche)}, et {enCours.length - 1} autre{enCours.length > 2 ? 's' : ''} en cours
						{:else}
							{p.feuille.manches === 1 ? 'Partie en cours' : nomManche(p.feuille, p.position.manche)}
						{/if}
					</span>
				</span>
			</a>
		{/if}
	</div>
	<div class="rejouer">
		{#if derniere}
			{const p = $derived(derniere)}
			<button class="btn" type="button" onclick={() => rejouerPartie(p)}>
				<span class="vignette" data-ambiance={ambianceDe(p.feuille)} data-jeu={p.feuille.id}><Embleme jeu={p.feuille.id} symbole={p.feuille.symbole} /></span>
				<span class="texte"><strong class="une-ligne">Rejouer à {p.feuille.nom}</strong> <span class="une-ligne discret">avec {noms(p)}</span></span>
				<Icone nom="rejouer" />
			</button>
		{/if}
	</div>

	</div>

	<Installer />

	<form class="filtres" role="search" onsubmit={(e) => e.preventDefault()}>
		<div class="champ dedans">
			<label for="recherche">Chercher un jeu</label>
			<input id="recherche" type="search" autocomplete="off" bind:value={recherche} />
		</div>
		<div class="champ dedans">
			<label for="nombre">Joueurs</label>
			<select id="nombre" bind:value={nombre}>
				<option value={0}>Tous</option>
				{#each { length: 12 }, i}<option value={i + 1}>{i + 1}</option>{/each}
			</select>
		</div>
		<fieldset class="tri segments">
			<legend class="sr">Jeux affichés</legend>
			{#each [['tous', 'Tous'], ['favoris', 'Favoris'], ['recents', 'Récents']] as const as [v, l] (v)}
				<label class="bascule">
					<input type="radio" name="tri" value={v} bind:group={tri} /><span>{l}</span>
				</label>
			{/each}
		</fieldset>
	</form>

	<section class="pile" aria-labelledby="jeux">
		<h2 id="jeux">Bibliothèque</h2>
		<p class="sr" role="status">{jeux.length} {jeux.length > 1 ? 'jeux affichés' : 'jeu affiché'}</p>
		{#if jeux.length}
			<ul class="jeux">
				{#each jeux as jeu (jeu.id)}<LigneJeu {jeu} />{/each}
			</ul>
		{:else}
			<div class="papier pile serre">
				{#if tri === 'favoris' && !app.favoris.length}
					<p>Aucun favori. Touchez l'étoile d'un jeu pour le retrouver ici.</p>
				{:else if tri === 'recents' && !recents.length}
					<p>Aucune partie jouée. Choisissez un jeu dans « Tous » pour commencer.</p>
				{:else}
					<Marcassin pose="cherche" />
					<p>Aucun jeu ne correspond. Changez la recherche, demandez ce jeu, ou comptez avec la feuille libre.</p>
					<div class="rang">
						<a class="btn principal" href={resolve(`/demander?jeu=${encodeURIComponent(recherche.trim().slice(0, 80))}`)}>Demander ce jeu</a>
						<a class="btn" href={resolve('/nouvelle?jeu=feuille-libre')}>Ouvrir la feuille libre</a>
						<a class="btn" href={resolve('/feuilles')}>Créer une feuille</a>
					</div>
				{/if}
			</div>
		{/if}
	</section>
</div>

<style>
	.suite {
		display: grid;
		gap: 0.75rem;
	}
	.suite:not(:has(.ardoise, .btn)) {
		display: none;
	}
	:global([data-accueil]:not([data-accueil=''])) .suite {
		display: grid;
	}
	.ardoise {
		display: grid;
		grid-template-columns: minmax(6.5rem, 38%) minmax(0, 1fr);
		align-items: center;
		gap: 1rem;
		height: 100%;
		padding: 0.75rem;
		text-decoration: none;
	}
	.ardoise:hover strong {
		text-decoration: underline;
	}
	.ardoise strong {
		font-size: 1.2rem;
		font-weight: 780;
		letter-spacing: -0.01em;
		line-height: 1.15;
	}
	.texte {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
		line-height: 1.3;
	}
	.craie-2 {
		color: var(--craie-2);
	}
	.une-ligne {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.deux-lignes {
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.rejouer .btn {
		width: 100%;
		height: 100%;
		min-height: 5rem;
		gap: 0.75rem;
		padding: 0.75rem 1.25rem 0.75rem 0.75rem;
		background: var(--papier);
		border-radius: var(--r3);
		text-align: left;
		font-weight: 400;
	}
	.rejouer strong {
		font-weight: 700;
	}
	.rejouer .texte {
		flex: 1;
	}
	/* Hauteurs réservées avant la lecture de la base : l'accueil ne saute pas. */
	:global([data-accueil~='reprise']) .reprendre {
		min-height: 8.5rem;
	}
	:global([data-accueil~='rejouer']) .rejouer {
		min-height: 5rem;
	}
	.reprendre:empty,
	.rejouer:empty {
		display: none;
	}
	:global([data-accueil~='reprise']) .reprendre:empty,
	:global([data-accueil~='rejouer']) .rejouer:empty {
		display: block;
	}
	.filtres {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(5.5rem, auto);
		gap: 0.75rem;
	}
	.tri {
		grid-column: 1 / -1;
		justify-self: start;
	}
	.jeux {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(9rem, 100%), 1fr));
		gap: 1.25rem 0.875rem;
	}
	@media (min-width: 48rem) {
		.suite {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.ardoise {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
		.rejouer .vignette {
			width: 5rem;
			height: 5rem;
		}
		.filtres {
			grid-template-columns: minmax(0, 22rem) 8rem auto;
			align-items: center;
		}
		.tri {
			grid-column: auto;
		}
		.jeux {
			grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
			gap: 1.75rem 1.25rem;
		}
	}
</style>
