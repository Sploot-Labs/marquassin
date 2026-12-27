<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { appeler, direErreur } from '#lib/etat/api.ts';
	import { chargerFiche, preparer } from '#lib/etat/photo.ts';
	import { calculer, calculVisible, champsDe } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nomManche, saisirPhoto } from '#lib/moteur/partie.ts';
	import { aVerifier, erreurLigne, valeurLue, type ElementLu, type LecturePhoto, type LigneLue } from '#lib/moteur/photo.ts';
	import { avisLimites, ecrireNombre } from '#lib/moteur/textes.ts';
	import type { Champ, Participant, Partie, Valeur } from '#lib/moteur/types.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';

	let {
		partie,
		participant,
		manche,
		ouvert = $bindable(false),
		enregistrer
	}: {
		partie: Partie;
		participant: Participant;
		manche: number;
		ouvert?: boolean;
		enregistrer: (valeurs: Record<string, Valeur | null>) => void;
	} = $props();

	let etape = $state<'choix' | 'attente' | 'proposition'>('choix');
	let probleme = $state('');
	let image = $state('');
	let lecture = $state<LecturePhoto | null>(null);
	/** À l'arrivée de la réponse, les lignes qui demandent un regard sont ouvertes. */
	let depliees = $state<Record<string, boolean>>({});
	/** Numéro du dernier envoi : une réponse plus ancienne est ignorée. */
	let envoi = 0;
	let titre = $state<HTMLElement>();
	let appareil: HTMLInputElement;
	let galerie: HTMLInputElement;

	const champs = $derived(champsDe(partie.feuille, manche));
	const deja = $derived(champs.some((c) => lireSaisie(partie, manche, participant.id, c.id) !== null));
	const valeurs = $derived(
		lecture ? Object.fromEntries(champs.map((c) => [c.id, valeurLue(c, lecture!.champs[c.id]!)])) : {}
	);
	const bloque = $derived(lecture !== null && champs.some((c) => erreurLigne(c, lecture!.champs[c.id]!)));
	const resultat = $derived(
		calculer(saisirPhoto(partie, manche, participant.id, valeurs)).participants.find((x) => x.participant.id === participant.id)
			?.manches[manche]
	);
	const score = $derived(
		!resultat || resultat.score === null || resultat.manquants.length
			? 'incomplet'
			: `${ecrireNombre(resultat.score)} ${Math.abs(resultat.score) > 1 ? 'points' : 'point'}`
	);
	const calculs = $derived((partie.feuille.calculs ?? []).filter((c) => calculVisible(c) && c.portee !== 'partie'));

	function recommencer() {
		envoi++;
		etape = 'choix';
		probleme = '';
		image = '';
		lecture = null;
	}
	$effect(() => {
		if (!ouvert) untrack(recommencer);
	});

	async function envoyer(e: Event & { currentTarget: HTMLInputElement }) {
		const fichier = e.currentTarget.files?.[0];
		/* Vidé, le champ accepte de nouveau la même photo. */
		e.currentTarget.value = '';
		if (!fichier || etape === 'attente') return;
		recommencer();
		const numero = envoi;
		etape = 'attente';
		try {
			const jpeg = await preparer(fichier);
			if (numero !== envoi) return;
			const l = await appeler<LecturePhoto>('POST', '/photo', { jeu: partie.feuille.id, version: partie.feuille.version, image: jpeg });
			if (numero !== envoi) return;
			if (l.lisible) {
				probleme = l.probleme;
				depliees = Object.fromEntries(champs.map((c) => [c.id, aVerifier(l.champs[c.id]!) || erreurLigne(c, l.champs[c.id]!) !== null]));
				image = jpeg;
				lecture = l;
				etape = 'proposition';
			} else {
				etape = 'choix';
				probleme = l.probleme || "La photo n'a pas pu être lue. Reprenez-la.";
			}
		} catch (e) {
			if (numero !== envoi) return;
			etape = 'choix';
			probleme = direErreur(e);
		}
		await tick();
		titre?.focus();
	}

	function changer(l: LigneLue, x: ElementLu, entree: HTMLInputElement | HTMLSelectElement) {
		if (/^\d{1,4}$/.test(entree.value.trim())) {
			x.valeur = Number(entree.value);
			x.sur = true;
			l.lu = true;
		}
		entree.value = String(x.valeur);
	}
	function ajouter(c: Champ, l: LigneLue) {
		const prises = l.elements.map((x) => x.valeur);
		const valeur = c.type === 'cases' ? (c.valeurs.find((n) => !prises.includes(n)) ?? c.valeurs[0]!) : 1;
		l.elements.push({ libelle: 'ajout à la main', valeur, sur: true });
		l.lu = true;
	}
	/** Le bouton touché disparaît : le focus passe à « Ajouter », dans la même ligne. */
	async function retirer(l: LigneLue, i: number, bouton: HTMLElement) {
		const suivant = bouton.closest('details')?.querySelector<HTMLElement>('[data-ajouter]');
		l.elements.splice(i, 1);
		await tick();
		suivant?.focus();
	}
	function confirmer(l: LigneLue, bouton: HTMLElement) {
		bouton.closest('details')?.querySelector<HTMLElement>('[data-ajouter]')?.focus();
		l.lu = true;
	}
	async function reprendre() {
		recommencer();
		await tick();
		titre?.focus();
	}
	const ecrire = (v: Valeur | null) =>
		v === null ? 'vide' : Array.isArray(v) ? (v.length ? `${v.join(' + ')} = ${ecrireNombre(v.reduce((a, b) => a + b, 0))}` : '0') : ecrireNombre(Number(v));
</script>

<Dialogue titre="Compter avec une photo" bind:ouvert>
	<h3 bind:this={titre} tabindex="-1">{participant.nom}{partie.feuille.manches === 1 ? '' : `, ${nomManche(partie.feuille, manche).toLowerCase()}`}</h3>
	<div role="status" class="pile serre">
		{#if etape === 'attente'}<p>Lecture de la photo… Cela peut prendre une minute.</p>
		{:else}
			{#if etape === 'proposition'}<p>Vérifiez le détail avant d'enregistrer. Une ligne se corrige en la dépliant.</p>{/if}
			{#if probleme}<p class="erreur">{probleme}</p>{/if}
		{/if}
	</div>

	{#if etape === 'attente'}
		<div><button class="btn" type="button" onclick={() => (ouvert = false)}>Annuler</button></div>
	{:else if etape === 'proposition' && lecture}
		<img src="data:image/jpeg;base64,{image}" alt="Aire de jeu de {participant.nom}" />
		<div class="lignes">
			{#each champs as c (c.id)}
				{const l = $derived(lecture.champs[c.id]!)}
				{const erreur = $derived(erreurLigne(c, l))}
				{const avis = $derived(avisLimites(c, valeurs[c.id] ?? null))}
				<details bind:open={depliees[c.id]}>
					<summary>
						<span class="nom">{c.libelle}{#if aVerifier(l)}<span class="avis">à vérifier</span>{/if}</span>
						<span class="valeur chiffres">{ecrire(valeurs[c.id] ?? null)}</span>
					</summary>
					<div class="pile serre">
						{#if l.doute}<p>{l.doute}</p>{/if}
						{#if !l.lu}<p>Cette ligne n'a pas pu être comptée. Elle restera vide si vous ne la remplissez pas.</p>{/if}
						{#if l.elements.length}
							<ul>
								{#each l.elements as x, i (x)}
									<li>
										<span class="libelle"><span>{x.libelle}</span>{#if !x.sur}<span class="avis">à vérifier</span>{/if}</span>
										{#if c.type === 'cases'}
											<select aria-label="Valeur de {x.libelle}" value={String(x.valeur)} onchange={(e) => changer(l, x, e.currentTarget)}>
												{#if !c.valeurs.includes(x.valeur)}<option value={String(x.valeur)}>{x.valeur}</option>{/if}
												{#each c.valeurs as n (n)}<option value={String(n)}>{n}</option>{/each}
											</select>
										{:else}
											<input aria-label="Valeur de {x.libelle}" type="text" inputmode="numeric" autocomplete="off" value={x.valeur} onchange={(e) => changer(l, x, e.currentTarget)} />
										{/if}
										<button class="btn nu" type="button" aria-label="Retirer {x.libelle}" onclick={(e) => retirer(l, i, e.currentTarget)}>Retirer</button>
									</li>
								{/each}
							</ul>
						{:else if l.lu}<p>Rien n'a été compté.</p>{/if}
						<div class="rang">
							<button class="btn" type="button" data-ajouter onclick={() => ajouter(c, l)}>Ajouter</button>
							{#if !l.lu}<button class="btn" type="button" onclick={(e) => confirmer(l, e.currentTarget)}>{l.elements.length ? 'Compter ces éléments' : "Il n'y en a pas"}</button>{/if}
						</div>
					</div>
				</details>
				{#if erreur}<p class="erreur">{erreur}</p>{:else if avis}<p class="erreur">{avis}</p>{/if}
			{/each}
		</div>
		<dl>
			{#each calculs as c (c.id)}
				{const v = $derived(resultat?.calculs[c.id] ?? null)}
				<div><dt>{c.libelle}</dt><dd class="chiffres">{v === null ? 'à venir' : ecrireNombre(v)}</dd></div>
			{/each}
			<div class="total"><dt>Total</dt><dd class="chiffres" data-score>{score}</dd></div>
		</dl>
		{#if deja}<p>{participant.nom} a déjà des points pour cette manche. Ils seront remplacés.</p>{/if}
		<div class="rang">
			<button class="btn principal" type="button" disabled={bloque} onclick={() => { enregistrer(valeurs); ouvert = false; }}>{deja ? 'Remplacer la saisie' : 'Enregistrer'}</button>
			<button class="btn" type="button" onclick={reprendre}>Reprendre une photo</button>
		</div>
	{:else}
		{#await chargerFiche(partie.feuille.id) then fiche}<p>{fiche?.consigne}</p>{/await}
		<p>La photo est envoyée à Anthropic pour être lue. Marquassin ne la garde pas. Ne cadrez que la table.</p>
		<div class="rang">
			<button class="btn principal" type="button" onclick={() => appareil.click()}>Prendre une photo</button>
			<button class="btn" type="button" onclick={() => galerie.click()}>Choisir une photo</button>
		</div>
	{/if}
	<input bind:this={appareil} type="file" accept="image/*" capture="environment" hidden onchange={envoyer} />
	<input bind:this={galerie} type="file" accept="image/*" hidden onchange={envoyer} />
</Dialogue>

<style>
	img {
		width: 100%;
		max-height: 40dvh;
		object-fit: contain;
		border-radius: var(--r1);
		background: var(--tapis-creux);
	}
	.lignes {
		display: grid;
		gap: 0.5rem;
	}
	details {
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r1);
		padding-inline: 0.75rem;
	}
	details[open] {
		padding-bottom: 0.75rem;
	}
	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-height: var(--geste);
		cursor: pointer;
	}
	.nom {
		font-weight: 700;
	}
	.valeur {
		font-weight: 750;
		text-align: right;
	}
	.avis {
		display: inline-block;
		margin-left: 0.5rem;
		padding: 0 0.5rem;
		border: 1.5px solid currentColor;
		border-radius: var(--r1);
		color: var(--alerte);
		font-size: 0.875rem;
		font-weight: 650;
	}
	ul {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 4.5rem auto;
		align-items: center;
		gap: 0.5rem;
	}
	.libelle {
		overflow-wrap: anywhere;
	}
	li input,
	li select {
		width: 100%;
		min-height: var(--geste);
		padding: 0.25rem 0.5rem;
		border: 1.5px solid var(--trait);
		border-radius: var(--r1);
		background: var(--papier);
		color: var(--encre);
		font: inherit;
		text-align: center;
	}
	dl {
		display: grid;
		gap: 0.375rem;
		margin: 0;
	}
	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.total {
		padding-top: 0.5rem;
		border-top: 1px solid var(--trait-doux);
	}
	.total dd {
		font-family: var(--chiffres);
		font-synthesis: none;
		font-size: 2rem;
		font-weight: 800;
		color: var(--bois);
	}
</style>
