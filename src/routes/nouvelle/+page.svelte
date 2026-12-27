<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { app, messages } from '#lib/etat/app.svelte.ts';
	import { apparence, chargerFeuille, lancer, nomPartage, nouveauJoueur, poserAmbiance } from '#lib/etat/outils.ts';
	import { cartes, doublon, listerParties } from '#lib/etat/liens.ts';
	import { ambianceDe } from '#lib/jeux/index.ts';
	import { creerPartie, derniereTablee, nouvelId } from '#lib/moteur/partie.ts';
	import { commencerPar } from '#lib/moteur/tirage.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import type { Feuille, Joueur, Partage, Participant, Partie } from '#lib/moteur/types.ts';
	import Enseigne from '#lib/composants/Enseigne.svelte';
	import { visuelDe } from '#lib/visuels.ts';
	import Icone from '#lib/composants/Icone.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';
	import LienVideo from '#lib/composants/LienVideo.svelte';

	let feuille = $state.raw<Feuille | null>(null);
	const visuel = $derived(feuille && visuelDe(feuille.id));
	let introuvable = $state(false);
	let joueurs = $state.raw<Joueur[]>([]);
	let parties = $state.raw<Partie[]>([]);
	/** Identifiants choisis, dans l'ordre du tour de table. */
	let choisis = $state.raw<string[]>([]);
	let nom = $state('');
	let erreurNom = $state('');
	let erreur = $state('');
	/** Choix fait à l'écran. Sans lui, le partage habituel, même s'il est lu après coup. */
	let partageChoisi = $state<string | null>(null);
	const partageHabituel = $derived.by(() => {
		const p = app.partage;
		if (p.type === 'groupe' && app.groupe(p.id)) return p.id;
		return p.type !== 'appareil' && app.compte ? 'compte' : 'appareil';
	});
	const ouPartager = $derived(partageChoisi ?? partageHabituel);
	let equipes = $state<Record<string, number>>({});
	let nombreEquipes = $state(2);
	/** L'équipe choisie, sinon chacun son tour. Un choix qui n'existe plus ne compte pas. */
	const equipeDe = (j: Joueur, i: number) => {
		const e = equipes[j.id];
		return e !== undefined && e < nombreEquipes ? e : i % nombreEquipes;
	};
	let zoneErreur = $state<HTMLElement>();
	let champNom = $state<HTMLInputElement>();

	/** Le bouton peut être touché avant la fin du chargement : il l'attend. */
	let chargement: Promise<Feuille | null> | undefined;
	/** Avant cela, le navigateur enverrait lui-même le formulaire : la page se rechargerait sans le nom écrit. */
	let pret = $state(false);
	onMount(async () => {
		pret = true;
		const id = page.url.searchParams.get('jeu') ?? 'feuille-libre';
		try {
			chargement = chargerFeuille(id);
			feuille = await chargement;
			introuvable = !feuille;
			const depot = await app.depot();
			const [lus, jouees] = await Promise.all([depot.lister('joueur'), listerParties()]);
			parties = jouees;
			/* Un joueur a pu être ajouté pendant la lecture : il reste choisi. */
			joueurs = [...lus, ...joueurs.filter((j) => !lus.some((x) => x.id === j.id))].sort((a, b) =>
				a.nom.localeCompare(b.nom, 'fr')
			);

			const demandes = page.url.searchParams.get('joueurs')?.split(',') ?? [];
			const carte = (x: string) => app.liens?.alias[x] ?? x;
			choisis = [...new Set(demandes.map(carte))].filter((x) => joueurs.some((j) => j.id === x) && !choisis.includes(x)).concat(choisis);
			refus = (await depot.reglage<string[]>('distincts')) ?? [];
		} catch (e) {
			console.error(e);
			introuvable = !feuille;
		}
	});

	$effect(() => (feuille ? poserAmbiance(ambianceDe(feuille), feuille.id) : undefined));

	const partage = $derived<Partage>(
		ouPartager === 'appareil'
			? { type: 'appareil' }
			: ouPartager === 'compte'
				? { type: 'compte', id: app.compte?.id ?? '' }
				: { type: 'groupe', id: ouPartager }
	);
	/* Tous les joueurs, une carte par personne. En groupe, les siens d'abord ; les autres y entrent en jouant. */
	const duGroupe = (j: Joueur) =>
		partage.type === 'groupe' &&
		joueurs.some((x) => x.partage.type === 'groupe' && x.partage.id === partage.id && (app.liens?.alias[x.id] ?? x.id) === j.id);
	const proposes = $derived(cartes(joueurs).sort((a, b) => Number(duGroupe(b)) - Number(duGroupe(a))));
	let refus = $state.raw<string[]>([]);
	const double = $derived(app.liens ? doublon(proposes, refus) : null);
	const selection = $derived(
		choisis.map((id) => proposes.find((j) => j.id === id)).filter((j) => j !== undefined)
	);

	/** Proposée tant que personne n'est choisi. */
	const tablee = $derived(
		feuille && !selection.length ? derniereTablee(parties, proposes.map((j) => j.id), feuille.joueurs) : []
	);
	const nomDe = (id: string) => proposes.find((j) => j.id === id)?.nom ?? '';

	function basculer(id: string) {
		erreur = '';
		choisis = choisis.includes(id) ? choisis.filter((x) => x !== id) : [...choisis, id];
	}
	function monter(i: number) {
		const liste = selection.map((j) => j.id);
		[liste[i - 1], liste[i]] = [liste[i]!, liste[i - 1]!];
		choisis = liste;
	}

	let course = $state.raw<typeof import('#lib/tirage/Course.svelte').default | null>(null);
	let courseOuverte = $state(false);
	async function tirer() {
		try {
			course = (await import('#lib/tirage/Course.svelte')).default;
			courseOuverte = true;
		} catch {
			messages.dire('Pas de réseau. Réessayez une fois connecté.');
		}
	}
	/** Le gagnant passe en tête. En équipes, chacun reste d'abord fixé dans la sienne. */
	function garder(gagnant: number) {
		if (feuille?.mode === 'equipes') equipes = Object.fromEntries(selection.map((j, i) => [j.id, equipeDe(j, i)]));
		choisis = commencerPar(selection.map((j) => j.id), gagnant);
	}

	/** Un second toucher pendant l'enregistrement ajouterait le joueur deux fois. */
	let ajoutEnCours = false;
	/** Ajoute le nom écrit dans le champ. Faux si rien n'a été ajouté. */
	async function ajouter(): Promise<boolean> {
		if (ajoutEnCours) return false;
		const propre = nom.trim();
		if (!propre) {
			erreurNom = 'Écrivez un nom, par exemple « Zoé ».';
			return false;
		}
		if (proposes.some((j) => j.nom.toLowerCase() === propre.toLowerCase())) {
			erreurNom = `« ${propre} » existe déjà. Choisissez un autre nom, ou touchez ce joueur dans la liste.`;
			return false;
		}
		const p: Partage =
			partage.type === 'appareil' && app.compte ? { type: 'compte', id: app.compte.id } : partage;
		const j = nouveauJoueur(propre, selection.length ? selection : proposes, nouvelId(), p);
		ajoutEnCours = true;
		try {
			await (await app.depot()).enregistrer('joueur', j);
		} catch (x) {
			console.error(x);
			erreurNom = "Le joueur n'a pas pu être enregistré. Libérez de la place, puis réessayez.";
			return false;
		} finally {
			ajoutEnCours = false;
		}
		joueurs = [...joueurs, j].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
		choisis = [...choisis, j.id];
		nom = '';
		erreurNom = '';
		erreur = '';
		return true;
	}

	function composer(f: Feuille): Participant[] {
		const membres = (l: Joueur[]) => l.map((j) => ({ id: j.id, nom: j.nom }));
		if (f.mode === 'cooperatif')
			return [
				{ id: nouvelId(), nom: 'Le groupe', couleur: 'bleu', symbole: 'marcassin', joueurs: membres(selection) }
			];
		if (f.mode === 'equipes') {
			const camps: Participant[] = [];
			for (let n = 0; n < nombreEquipes; n++) {
				const l = selection.filter((j, i) => equipeDe(j, i) === n);
				camps.push({
					id: nouvelId(),
					nom: l.map((j) => j.nom).join(' et ').slice(0, 40) || `Équipe ${n + 1}`,
					...apparence(camps),
					joueurs: membres(l)
				});
			}
			/* L'équipe du premier joueur ouvre le tour. */
			return selection[0] ? commencerPar(camps, equipeDe(selection[0], 0)) : camps;
		}
		return selection.map(({ id, nom, couleur, symbole }) => ({
			id,
			nom,
			couleur,
			symbole,
			joueurs: [{ id, nom }]
		}));
	}

	async function commencer() {
		feuille ??= (await chargement?.catch(() => null)) ?? null;
		if (!feuille) return;
		/* Un nom écrit sans toucher « Ajouter » compte aussi. */
		if (nom.trim() && !(await ajouter())) {
			erreur = '';
			champNom?.focus();
			return;
		}
		const { min, max } = feuille.joueurs;
		const n = selection.length;
		erreur =
			n < min
				? `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}. Ajoutez-en ${min - n}.`
				: n > max
					? `Cette feuille accepte ${max} joueurs au plus. Retirez-en ${n - max}.`
					: '';
		const participants = composer(feuille);
		if (!erreur && participants.some((p) => p.joueurs.length === 0))
			erreur = 'Une équipe est vide. Placez au moins un joueur dans chacune.';
		if (erreur) {
			zoneErreur?.focus();
			return;
		}
		try {
			await app.regler('partage', partage);
			await lancer(creerPartie(feuille, participants, partage));
		} catch (e) {
			console.error(e);
			messages.dire("La partie n'a pas pu être enregistrée. Libérez de la place, puis réessayez.");
		}
	}
</script>

<svelte:head><title>{feuille ? `Joueurs pour ${feuille.nom}` : 'Nouvelle partie'}, Marquassin</title></svelte:head>

{#if introuvable}
	<div class="pile">
		<h1>Jeu introuvable</h1>
		<p>Cette feuille n'existe pas ou a été supprimée. Choisissez un autre jeu.</p>
		<div><a class="btn principal" href={resolve('/')}>Voir les jeux</a></div>
	</div>
{:else}
	<div class="pile ecran">
		<Enseigne {feuille} />
		<!-- La place du lien est gardée pendant la lecture de la feuille : la suite ne saute pas. -->
		{#if feuille}<LienVideo jeu={feuille} />{:else}<div class="place-video" aria-hidden="true"></div>{/if}

		{#if app.compte}
			<div class="champ dedans partage">
				<label for="partage">Enregistrer la partie dans</label>
				<select id="partage" bind:value={() => ouPartager, (v) => (partageChoisi = v)}>
					<option value="appareil">{nomPartage({ type: 'appareil' })}</option>
					<option value="compte">{nomPartage({ type: 'compte', id: '' })}</option>
					{#each app.groupes as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
				</select>
			</div>
		{/if}

		<div class="pile table">
		<fieldset>
			<legend><h2>Qui joue ?</h2></legend>
			{#if tablee.length}
				<button class="btn tablee" type="button" onclick={() => ((erreur = ''), (choisis = tablee))}><Icone nom="rejouer" /><span>Comme la dernière fois : {enumerer(tablee.map(nomDe))}</span></button>
			{/if}
			{#if proposes.length}
				<ul class="joueurs">
					{#each proposes as j (j.id)}
						<li>
							<label class="bascule tuile" data-couleur={j.couleur}>
								<input
									type="checkbox"
									checked={choisis.includes(j.id)}
									onchange={() => basculer(j.id)}
								/>
								<span>
									<Jeton {...j} grand />
									<span class="nom">{j.nom}</span>
									{#if choisis.includes(j.id)}<b class="tour chiffres" aria-hidden="true">{choisis.indexOf(j.id) + 1}</b>{/if}
								</span>
							</label>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="discret">Écrivez le nom des joueurs ci-dessous. Ils seront proposés la prochaine fois.</p>
			{/if}
		</fieldset>
		{#if selection.length > 1 && feuille}
			<button class="btn premier" type="button" onclick={tirer}><Icone nom="patte" />Qui commence ?</button>
		{/if}
		{#if double}<p>{double[0].nom} a deux cartes. <a href={resolve('/joueurs')}>Les réunir</a></p>{/if}

		<form class="ajout" onsubmit={async (e) => { e.preventDefault(); if (await ajouter()) champNom?.focus(); }}>
			<div class="champ">
				<label for="nom">Ajouter un joueur</label>
				<input
					id="nom"
					bind:this={champNom}
					bind:value={nom}
					maxlength="40"
					autocomplete="off"
					autocapitalize="words"
					enterkeyhint="done"
					aria-invalid={erreurNom ? 'true' : undefined}
					aria-describedby={erreurNom ? 'erreur-nom' : undefined}
				/>
			</div>
			<button class="btn" type="submit" disabled={!pret}><Icone nom="plus" /> Ajouter</button>
			{#if erreurNom}<p id="erreur-nom" class="erreur" role="alert">{erreurNom}</p>{/if}
		</form>
		</div>

		{#if selection.length > 1 && feuille}
			<section class="pile serre" aria-labelledby="ordre">
				<h2 id="ordre">{feuille.mode === 'equipes' ? 'Équipes' : 'Ordre du tour'}</h2>
				{#if feuille.mode === 'equipes'}
					<div class="rang">
						<label for="nb">Nombre d'équipes</label>
						<select id="nb" class="btn" bind:value={nombreEquipes}>
							{#each [2, 3, 4] as n (n)}<option value={n}>{n}</option>{/each}
						</select>
					</div>
				{/if}
				<ol class="ordre papier">
					{#each selection as j, i (j.id)}
						<li>
							<span class="place"><span class="chiffres discret">{i + 1}</span><Jeton {...j} /><span>{j.nom}</span></span>
							{#if feuille.mode === 'equipes'}
								<select
									class="btn"
									aria-label="Équipe de {j.nom}"
									value={equipeDe(j, i)}
									onchange={(e) => (equipes[j.id] = Number(e.currentTarget.value))}
								>
									{#each { length: nombreEquipes }, n}<option value={n}>Équipe {n + 1}</option>{/each}
								</select>
							{:else if i > 0}
								<button class="btn" type="button" aria-label="Avancer {j.nom} d'une place" onclick={() => monter(i)}>
									<Icone nom="haut" />
								</button>
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<!-- Présent dès la lecture de la feuille : le bouton ne saute pas. -->
		{#if !feuille || feuille.remarques?.length || feuille.source}
			<details class="papier plie">
				<summary>À savoir sur ce décompte</summary>
				<div class="pile serre">
					{#each feuille?.remarques ?? [] as r (r)}<p>{r}</p>{/each}
					{#if feuille?.source}
						<p class="discret">
							Source :
							{#if feuille.source.url}<a href={feuille.source.url} rel="noreferrer">{feuille.source.titre}</a
								>{:else}{feuille.source.titre}{/if}.
							{feuille.source.remarque ?? ''}
						</p>
						{#if visuel?.credit}
							<p class="discret"><a href={visuel.credit.url} rel="noreferrer">{visuel.credit.texte}</a>.</p>
						{:else if visuel}
							<p class="discret">Le logo et l'illustration appartiennent à l'éditeur du jeu.</p>
						{/if}
					{/if}
				</div>
			</details>
		{/if}

		<div class="depart">
			<p class="erreur" bind:this={zoneErreur} tabindex="-1" role="alert">{erreur}</p>
			<button class="btn principal" type="button" onclick={commencer}>
				{selection.length ? `Commencer à ${selection.length}` : 'Commencer'}
			</button>
		</div>
	</div>
{/if}

{#if course}
	{const Course = $derived(course)}
	<Course joueurs={selection} bind:ouvert={courseOuverte} {garder} />
{/if}

<style>
	/* Un joueur choisi s'allume dans sa couleur, avec sa place dans le tour. */
	.joueurs {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(6.25rem, 100%), 1fr));
		gap: 0.625rem;
	}
	.joueurs li {
		display: grid;
	}
	.tuile > span {
		position: relative;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.5rem;
		padding: 1rem 0.4rem 0.75rem;
		background: var(--papier);
		border-radius: var(--r2);
		transition: transform 140ms ease-out;
	}
	.tuile input:active + span {
		transform: scale(0.96);
	}
	.tuile input:checked + span {
		background: var(--joueur);
		color: #fff;
		--jeton-fond: transparent;
	}
	.nom {
		max-width: 100%;
		font-size: 0.95rem;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 11 4 4;
	}
	.tour {
		position: absolute;
		top: 0.4rem;
		right: 0.6rem;
		font-size: 1.05rem;
		font-weight: 800;
	}
	.place-video {
		height: var(--geste);
	}
	:global([data-sans-video]) .place-video {
		display: none;
	}
	.ajout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: end;
		max-width: 34rem;
	}
	.ajout .erreur {
		grid-column: 1 / -1;
	}
	.partage {
		max-width: 34rem;
	}
	/* À côté du titre : visible sans défiler, même à huit joueurs. */
	.table {
		position: relative;
	}
	.table legend {
		display: flex;
		align-items: center;
		min-height: calc(var(--geste) + var(--proche));
	}
	.premier {
		position: absolute;
		top: 0;
		right: 0;
	}
	@media (min-width: 48rem) {
		.premier {
			right: auto;
			left: 8rem;
		}
	}
	.tablee {
		width: 100%;
		max-width: 34rem;
		justify-content: flex-start;
		margin-bottom: 0.625rem;
		background: var(--papier);
		text-align: left;
	}
	@media (max-width: 20.5rem) {
		.premier {
			position: static;
		}
	}
	.ordre {
		max-width: 34rem;
		padding-block: 0.25rem;
	}
	.ordre li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.75rem;
		overflow-wrap: anywhere;
	}
	.ordre li + li {
		border-top: 1px solid var(--trait-doux);
	}
	.place {
		display: grid;
		grid-template-columns: 1rem auto minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
		font-weight: 600;
	}
	summary {
		min-height: 2.75rem;
		display: list-item;
		padding-block: 0.6rem;
		cursor: pointer;
		font-weight: 650;
	}
	/* Le bouton collant ne couvre jamais l'élément qui a le focus. */
	:global(html:has(.depart)) {
		scroll-padding-bottom: calc(var(--barre) + 6.5rem);
	}
	.depart {
		position: sticky;
		bottom: calc(var(--barre) + env(safe-area-inset-bottom));
		margin-inline: calc(-1 * var(--gouttiere));
		padding: 1.5rem var(--gouttiere) 0.75rem;
		background: linear-gradient(transparent, var(--tapis) 1.5rem);
	}
	.depart .btn {
		width: 100%;
		max-width: 34rem;
		min-height: 3.75rem;
		border-radius: var(--r2);
		font-size: 1.2rem;
	}
	.depart .erreur:not(:empty) {
		padding-bottom: 0.5rem;
	}
	@media (min-width: 48rem) {
		.joueurs {
			grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		}
		.depart {
			bottom: 0;
			max-width: 34rem;
			margin-inline: 0;
			padding-inline: 0;
		}
	}
	@media (max-height: 26rem) {
		.depart {
			position: static;
		}
	}
</style>
