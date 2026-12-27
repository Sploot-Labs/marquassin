<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { app } from '#lib/etat/app.svelte.ts';
	import boites from '#lib/boites.json';
	import FeuilleBoite from '#lib/composants/FeuilleBoite.svelte';
	import { consigne, contenuDe, planifier } from '#lib/impression.ts';
	import { chargerFeuille, ecrireDate } from '#lib/etat/outils.ts';
	import { catalogue } from '#lib/jeux/index.ts';
	import { aUneFinale, calculer, calculVisible, champsDe, type Manche } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nomManche } from '#lib/moteur/partie.ts';
	import { ecrireNombre, ecrireValeur, phraseResultat } from '#lib/moteur/textes.ts';
	import type { Feuille, Partie } from '#lib/moteur/types.ts';

	let partie = $state.raw<Partie | null>(null);
	let feuille = $state.raw<Feuille | null>(null);
	let perso = $state.raw<{ id: string; nom: string }[]>([]);
	let jeu = $state('pixies');
	let joueurs = $state(4);
	let manches = $state(10);
	let choix = $state<'boite' | 'A4' | 'A5'>('boite');
	/** Une partie jouée s'imprime en page entière ; une feuille vierge se range dans la boîte. */
	const enBoite = $derived(!partie && choix === 'boite');
	const papier = $derived(choix === 'A5' ? 'A5' : 'A4');
	let longueur = $state<number | null>(null);
	let largeur = $state<number | null>(null);
	let sobre = $state(false);
	let cadre = $state(0);
	/** Sans choix explicite, l'orientation suit le nombre de colonnes. */
	let sensChoisi = $state<'portrait' | 'landscape' | null>(null);
	const sens = $derived(sensChoisi ?? ((partie ? partie.participants.length : joueurs) > 5 ? 'landscape' : 'portrait'));
	let erreur = $state('');

	const boiteDe = (id: string) =>
		Object.hasOwn(boites, id) ? (boites as Record<string, { mm: number[] | null; sur: boolean }>)[id] : undefined;
	const boite = $derived(feuille && boiteDe(feuille.id));
	/** Sans dimensions, la page A4 se range telle quelle. */
	const mesure = $derived(longueur !== null && largeur !== null && longueur >= 40 && largeur >= 40);
	const contenu = $derived(feuille && contenuDe(feuille, joueurs));
	const plan = $derived(enBoite && contenu ? planifier(contenu, mesure ? [longueur!, largeur!] : [400, 400]) : null);

	async function choisir(id: string) {
		erreur = '';
		const f = await chargerFeuille(id).catch(() => null);
		if (!f) {
			erreur = 'Cette feuille ne se charge pas. Choisissez-en une autre, ou réessayez avec le réseau.';
			return;
		}
		feuille = f;
		joueurs = f.mode === 'equipes' ? 2 : f.mode === 'cooperatif' ? 5 : Math.min(8, f.joueurs.max);
		const b = boiteDe(f.id);
		[longueur, largeur] = b?.mm ? [b.mm[0]!, b.mm[1]!] : [null, null];
	}
	onMount(async () => {
		const q = page.url.searchParams;
		const depot = await app.depot();
		perso = (await depot.lister('feuille')).map((x) => ({ id: x.id, nom: x.feuille.nom }));
		const p = q.get('partie');
		if (p) {
			partie = await depot.lire('partie', p);
			if (partie) {
				feuille = partie.feuille;
				return;
			}
			erreur = 'Cette partie est introuvable. Voici une feuille vierge à la place.';
		}
		jeu = q.get('jeu') ?? 'pixies';
		await choisir(jeu);
	});

	/* Le format de page ne se règle qu'avec @page, jamais par un style de bloc. */
	$effect(() => {
		const regle = new CSSStyleSheet();
		regle.replaceSync(
			enBoite
				? `@page { size: A4 ${plan && plan.page[0] > plan.page[1] ? 'landscape' : 'portrait'}; margin: 0; }`
				: `@page { size: ${papier} ${sens}; margin: ${papier === 'A4' ? 12 : 8}mm; }`
		);
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, regle];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== regle);
		};
	});

	const r = $derived(partie && calculer(partie));
	const noms = $derived(partie ? partie.participants.map((p) => p.nom) : Array.from({ length: joueurs }, () => ''));
	const lignes = $derived<Manche[]>(
		feuille
			? [
					...Array.from({ length: partie ? partie.manches : (feuille.manches ?? manches) }, (_, i) => i),
					...(aUneFinale(feuille) ? (['F'] as const) : [])
				]
			: []
	);
	/** Une seule case par manche : la ligne du score suffit. */
	const simple = $derived(feuille !== null && feuille.champs.length === 1);
	const nb = (n: number | null | undefined) => (n == null ? '' : ecrireNombre(n));
</script>

<svelte:head><title>{feuille ? `Imprimer ${feuille.nom}` : 'Imprimer une feuille'}, Marquassin</title></svelte:head>

<div class="pile reglages">
	<h1>Imprimer {partie ? 'la partie' : 'une feuille vierge'}</h1>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	<div class="options">
		{#if !partie}
			<div class="champ">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={jeu} onchange={() => choisir(jeu)}>
					{#each [...catalogue, ...perso] as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
			{#if !(enBoite && feuille?.mode === 'cooperatif' && feuille.manches !== 1)}<div class="champ">
				<label for="joueurs">{feuille?.mode === 'equipes' ? 'Équipes' : feuille?.mode === 'cooperatif' ? 'Parties' : 'Joueurs'}</label>
				<select id="joueurs" bind:value={joueurs}>
					{#each { length: feuille?.mode === 'cooperatif' ? 8 : (feuille?.joueurs.max ?? 8) }, i}<option value={i + 1}>{i + 1}</option>{/each}
				</select>
			</div>{/if}
			{#if feuille?.manches === null && !enBoite}
				<div class="champ">
					<label for="manches">Manches</label>
					<select id="manches" bind:value={manches}>{#each [5, 10, 15, 20] as n (n)}<option value={n}>{n}</option>{/each}</select>
				</div>
			{/if}
		{/if}
		<div class="champ">
			<label for="papier">Papier</label>
			<select id="papier" bind:value={() => (partie ? papier : choix), (v) => (choix = v)}>
				{#if !partie}<option value="boite">Boîte du jeu</option>{/if}
				<option>A4</option><option>A5</option>
			</select>
		</div>
		{#if enBoite}
			<div class="champ">
				<label for="longueur">Longueur, en mm</label>
				<input id="longueur" type="number" inputmode="numeric" min="40" max="700" bind:value={longueur} />
			</div>
			<div class="champ">
				<label for="largeur">Largeur, en mm</label>
				<input id="largeur" type="number" inputmode="numeric" min="40" max="700" bind:value={largeur} />
			</div>
		{:else}<div class="champ">
			<label for="sens">Orientation</label>
			<select id="sens" bind:value={() => sens, (v) => (sensChoisi = v)}><option value="portrait">Portrait</option><option value="landscape">Paysage</option></select>
		</div>{/if}
	</div>
	{#if enBoite}
		<label class="coche"><input type="checkbox" bind:checked={sobre} /> Économiser l'encre, sans illustration</label>
		<div role="status">
			{#if plan}<p>{consigne(plan)}</p>
			{:else if feuille}<p>Cette boîte est trop petite pour autant de colonnes. Choisissez moins de joueurs, ou le papier A4.</p>{/if}
			{#if feuille && !mesure}<p>Mesurez l'extérieur de votre boîte et indiquez sa longueur et sa largeur : la feuille prendra sa taille.</p>
			{:else if boite && !boite.sur}<p>Les dimensions de cette boîte sont à vérifier : mesurez la vôtre avant de couper.</p>{/if}
		</div>
	{/if}
	<div class="rang">
		<button class="btn principal" type="button" disabled={!feuille || (enBoite && !plan)} onclick={() => print()}>Imprimer</button>
		<p class="discret">Pour un fichier PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d'impression.{enBoite ? " Gardez l'échelle à 100 %." : ''}</p>
	</div>
	<h2>Aperçu</h2>
</div>

{#if feuille}
	{const f = $derived(feuille)}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="apercu" role="region" aria-label="Aperçu de la feuille" tabindex="0" bind:clientWidth={cadre}>
		{#if enBoite}
			{#if plan && contenu}
				<!-- Réduit à la largeur de l'écran ; le papier garde la vraie taille. -->
				<div class="echelle" style:zoom={cadre ? Math.min(1, (cadre - 24) / (plan.page[0] * 3.7796)) : 1}>
					<FeuilleBoite feuille={f} {contenu} {plan} {sobre} />
				</div>
			{/if}
		{:else}<article class="feuille" data-papier={papier} data-sens={sens}>
			<div class="entete">
				<p class="titre">{f.nom}</p>
				<p>{partie ? ecrireDate(partie.termineeLe ?? partie.creeLe) : 'Date :'}</p>
			</div>
			{#if partie?.statut === 'terminee'}<p>{phraseResultat(partie)}</p>{/if}
			<table>
				<caption class="sr">Feuille de scores de {f.nom}</caption>
				<thead>
					<tr>
						<th scope="col"><span class="sr">Catégorie</span></th>
						{#each noms as n, i (i)}<th scope="col">{#if n}{n}{:else}<span class="sr">Joueur {i + 1}, nom à écrire</span>{/if}</th>{/each}
					</tr>
				</thead>
				{#each lignes as m (m)}
					<tbody>
						{#if !simple}
							{#if f.manches !== 1}
								<tr class="manche"><th scope="rowgroup" colspan={noms.length + 1}>{nomManche(f, m)}</th></tr>
							{/if}
							{#each champsDe(f, m) as c, i (c.id)}
								{#if f.manches === 1 && c.section && c.section !== champsDe(f, m)[i - 1]?.section}
									<tr class="manche"><th scope="rowgroup" colspan={noms.length + 1}>{c.section}</th></tr>
								{/if}
								<tr>
									<th scope="row">{c.libelle}</th>
									{#each noms as _, k (k)}
										<td>{#if partie}{ecrireValeur(c, lireSaisie(partie, m, partie.participants[k]!.id, c.id))}{:else if c.type === 'case'}<span class="carre"></span>{/if}</td>
									{/each}
								</tr>
							{/each}
							{#each (f.calculs ?? []).filter((c) => calculVisible(c) && (c.portee ?? 'manche') === (m === 'F' ? 'partie' : 'manche')) as c (c.id)}
								<tr class="calcul">
									<th scope="row">{c.libelle}</th>
									{#each noms as _, k (k)}<td>{nb(m === 'F' ? r?.participants[k]?.finale?.calculs[c.id] : r?.participants[k]?.manches[m]?.calculs[c.id])}</td>{/each}
								</tr>
							{/each}
						{/if}
						{#if simple || f.manches !== 1}
							<tr class={{ score: !simple }}>
								<th scope="row">{simple ? nomManche(f, m) : m === 'F' ? 'Points de fin' : 'Score de la manche'}</th>
								{#each noms as _, k (k)}<td>{nb(m === 'F' ? r?.participants[k]?.finale?.score : r?.participants[k]?.manches[m]?.score)}</td>{/each}
							</tr>
						{/if}
					</tbody>
				{/each}
				<tbody>
					<tr class="total"><th scope="row">Total</th>{#each noms as _, k (k)}<td>{nb(r?.participants[k]?.total)}</td>{/each}</tr>
					{#if r && f.mode !== 'cooperatif'}
						<tr><th scope="row">Rang</th>{#each r.participants as x (x.participant.id)}<td>{x.participant.retire ? 'Retiré' : x.total === null ? '' : x.rang}</td>{/each}</tr>
					{/if}
				</tbody>
			</table>
			{#if partie?.note}<p>Note : {partie.note}</p>{/if}
			{#if !partie}
				<div class="pied">
					{#each f.champs.filter((c) => c.aide) as c (c.id)}<p>{c.libelle} : {c.aide}.</p>{/each}
					{#each f.remarques ?? [] as x (x)}<p>{x}</p>{/each}
				</div>
			{/if}
		</article>{/if}
	</div>
{/if}

<style>
	.options {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(9rem, 100%), 1fr));
		max-width: 60rem;
	}
	.apercu {
		/* Retient aussi les textes masqués, placés en absolu. */
		position: relative;
		overflow-x: auto;
		margin-top: 0.5rem;
		padding: 0.75rem;
		background: var(--tapis-creux);
		border-radius: 0.375rem;
	}
	.feuille {
		background: #fff;
		color: #000;
		width: 210mm;
		padding: 12mm;
		font-size: 11pt;
		line-height: 1.25;
	}
	.feuille[data-sens='landscape'] {
		width: 297mm;
	}
	.feuille[data-papier='A5'] {
		width: 148mm;
		padding: 8mm;
		font-size: 9pt;
	}
	.feuille[data-papier='A5'][data-sens='landscape'] {
		width: 210mm;
	}
	.entete {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 2em;
		padding-bottom: 3mm;
	}
	.entete p:last-child {
		min-width: 12em;
	}
	.titre {
		font-family: var(--titre);
		font-size: 1.8em;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		margin-block: 2mm;
	}
	th,
	td {
		border: 0.3mm solid #555;
		height: 7.5mm;
		padding: 0.5mm 1.5mm;
		text-align: center;
		overflow-wrap: anywhere;
		font-variant-numeric: tabular-nums;
	}
	[data-papier='A5'] th,
	[data-papier='A5'] td {
		height: 6mm;
	}
	thead th {
		height: 11mm;
		border-bottom-width: 0.6mm;
	}
	th:first-child {
		width: 45mm;
		text-align: left;
		font-weight: 500;
	}
	[data-papier='A5'] th:first-child {
		width: 34mm;
	}
	tbody {
		break-inside: avoid;
	}
	.manche th {
		height: 6mm;
		font-weight: 700;
		border-inline-color: transparent;
	}
	.calcul th {
		font-style: italic;
	}
	.score th,
	.score td {
		border-bottom-width: 0.6mm;
		font-weight: 700;
	}
	.total th,
	.total td {
		height: 11mm;
		border-width: 0.6mm;
		font-size: 1.25em;
		font-weight: 800;
	}
	.carre {
		display: inline-block;
		width: 4mm;
		height: 4mm;
		border: 0.4mm solid #000;
		vertical-align: middle;
	}
	.pied {
		font-size: 0.85em;
	}
	.pied p {
		max-width: none;
	}
	.coche {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 2.75rem;
	}
	@media print {
		.echelle {
			zoom: 1 !important;
		}
		.reglages {
			display: none;
		}
		.apercu {
			overflow: visible;
			margin: 0;
			padding: 0;
			background: none;
		}
		.feuille,
		.feuille[data-papier][data-sens] {
			width: 100%;
			padding: 0;
		}
	}
</style>
