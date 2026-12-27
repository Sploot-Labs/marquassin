<script lang="ts">
	import type { Champ, ChampCompteur, Participant, Partie, Valeur } from '#lib/moteur/types.ts';
	import { calculVisible, champsDe, type ResultatCase } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nomManche, nouvelId } from '#lib/moteur/partie.ts';
	import { avisLimites, ecrireNombre } from '#lib/moteur/textes.ts';
	import { champPresente, presentationDe } from '#lib/presentation.ts';
	import Badge from '#lib/composants/Badge.svelte';
	import Icone from '#lib/composants/Icone.svelte';
	import Pave from './Pave.svelte';

	let {
		partie,
		participant,
		resultat,
		saisir,
		valider
	}: {
		partie: Partie;
		participant: Participant;
		resultat: ResultatCase | null | undefined;
		saisir: (champ: Champ, valeur: Valeur | null, fusion?: string) => void;
		valider: () => void;
	} = $props();

	const uid = $props.id();
	const manche = $derived(partie.position.manche);
	const champs = $derived(champsDe(partie.feuille, manche));
	const sections = $derived.by(() => {
		const liste: { nom: string; champs: Champ[] }[] = [];
		for (const c of champs) {
			const nom = c.section ?? '';
			const s = liste.at(-1);
			if (s?.nom === nom) s.champs.push(c);
			else liste.push({ nom, champs: [c] });
		}
		return liste;
	});
	const presentation = $derived(presentationDe(partie.feuille.id));
	const colonnes = $derived(presentation.colonnes ?? 1);
	/** Les nombres qui se suivent deviennent des tuiles ; la dernière d'une série impaire prend la rangée. */
	function tuile(liste: Champ[], i: number): false | 'simple' | 'seule' {
		const nombre = (n: number) => liste[n]?.type === 'nombre';
		if (colonnes < 2 || !nombre(i) || (!nombre(i - 1) && !nombre(i + 1))) return false;
		let debut = i;
		while (nombre(debut - 1)) debut--;
		return !nombre(i + 1) && (i - debut) % colonnes === 0 ? 'seule' : 'simple';
	}
	/** Une aide longue passe sous la ligne, sur toute la largeur. */
	const longue = (aide?: string) => (aide?.length ?? 0) > 14;
	const nombres = $derived(champs.filter((c) => c.type === 'nombre'));
	/** Les cases où l'on tape des chiffres : Entrée va de l'une à l'autre. */
	const aTaper = $derived(champs.filter((c) => c.type === 'nombre' || c.type === 'compteur'));
	/** Case dont le pavé est ouvert. S'il n'y a qu'un nombre, il l'est d'office. */
	let active = $state<string | null>(null);
	let fusion = $state('');
	/** La case vient d'être touchée : son contenu est sélectionné, taper le remplace. */
	let entree = false;
	const doffice = $derived(champs.length <= 2 && nombres.length === 1);
	const ouverte = $derived(active ?? (doffice ? nombres[0]!.id : null));
	/** Le pavé toujours ouvert passe sous l'autre case, sinon il la pousse hors de l'écran. */
	const paveDessous = $derived(doffice && champs.every((c) => c.type === 'nombre' || c.type === 'case'));

	const calculs = $derived(
		(partie.feuille.calculs ?? []).filter(
			(c) => calculVisible(c) && (c.portee ?? 'manche') === (manche === 'F' ? 'partie' : 'manche')
		)
	);
	const de = $derived(`de ${participant.nom}`);
	const lire = (c: Champ) => lireSaisie(partie, manche, participant.id, c.id);

	function ouvrir(c: Champ) {
		if (c.type === 'nombre') montrerPave(c);
		if (active === c.id && fusion) return;
		active = c.id;
		fusion = nouvelId();
	}
	/** Près du bas de l'écran, le pavé s'ouvrirait derrière la barre : la page défile juste assez. */
	function montrerPave(c: Champ) {
		requestAnimationFrame(() => {
			document.getElementById(`${uid}-${c.id}`)?.closest('.lignes')?.querySelector('.pave')?.scrollIntoView({
				block: 'nearest',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
			});
		});
	}
	/* Changer de joueur ou de manche commence une nouvelle frappe. */
	$effect(() => {
		void participant.id;
		void manche;
		active = null;
		fusion = nouvelId();
	});

	function lireNombre(texte: string): number | null | undefined {
		const t = texte.replace(/[\u2212\u2013]/g, '-').replace(/\s/g, '');
		if (t === '' || t === '-') return null;
		return /^-?\d{1,7}$/.test(t) ? Number(t) : undefined;
	}
	function frapper(c: Champ, champ: HTMLInputElement) {
		const n = lireNombre(champ.value);
		if (n === undefined) champ.value = texteDe(c);
		else saisir(c, n, fusion);
	}
	const texteDe = (c: Champ) => {
		const v = lire(c);
		return typeof v === 'number' ? ecrireNombre(v).replace(/\s/g, '') : '';
	};
	function valider1(c: Champ) {
		const i = aTaper.findIndex((x) => x.id === c.id);
		const suivante = aTaper[i + 1];
		if (suivante) document.getElementById(`${uid}-${suivante.id}`)?.focus();
		else {
			/* Range le clavier du téléphone avant de passer au joueur suivant. */
			if (c.type === 'compteur') document.getElementById(`${uid}-${c.id}`)?.blur();
			valider();
		}
	}

	function voisine(c: ChampCompteur, sens: 1 | -1): number | null {
		const v = lire(c);
		const liste = c.valeurs;
		const min = liste?.[0] ?? c.min ?? -Infinity;
		if (typeof v !== 'number') {
			if (sens === -1) return null;
			return liste ? (liste.find((x) => x > 0) ?? liste[0]!) : Math.max(1, Number.isFinite(min) ? min : 1);
		}
		/* Une valeur tapée peut sortir de la liste ou des limites : on revient à la plus proche. */
		if (liste) return (sens === 1 ? liste.find((x) => x > v) : liste.findLast((x) => x < v)) ?? null;
		const max = c.max ?? Infinity;
		if (sens === 1) return v >= max ? null : Math.max(v + 1, min);
		return v <= min ? null : Math.min(v - 1, max);
	}
	function regler(c: Champ, valeur: number | null) {
		fusion = nouvelId();
		saisir(c, valeur);
	}
	const unite = (c: Champ) => c.unite ?? `un point à ${c.libelle}`;
	const horsLimites = (c: Champ) => avisLimites(c, lire(c));
	function basculerCase(c: Champ, n: number) {
		const v = lire(c);
		const l = Array.isArray(v) ? v : [];
		saisir(c, l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b));
	}
</script>

{#each sections as s, i (s.nom + i)}
	<section class="papier" aria-labelledby={s.nom ? `${uid}-s${i}` : undefined} aria-label={s.nom ? undefined : `Points ${de}`}>
		{#if s.nom}<h2 id="{uid}-s{i}">{s.nom}</h2>{/if}
		<div class={['lignes', { doffice: paveDessous }]} style:--n={colonnes}>
		{#each s.champs as c, rang (c.id)}
			{const v = $derived(lire(c))}
			{const vide = $derived(v === null)}
			{const x = $derived(champPresente(presentation, c, manche))}
			{const place = $derived(tuile(s.champs, rang))}
			<div class={['ligne', { 'cote-nom': c.type === 'compteur' || (c.type === 'nombre' && !place), tuile: place, seule: place === 'seule', serree: place && colonnes > 2, ouverte: place && ouverte === c.id }]} data-teinte={x.teinte}>
				{#if c.type === 'cases'}
					<fieldset>
						<legend class="nom">{c.libelle}<span class="sr">, {de}</span></legend>
						<div class="cote">
							{#if x.aide}<p class="aide">{x.aide}</p>{/if}
							<div class="bout">
								<output class="valeur somme chiffres">
									{#if vide}<span class="vide">vide</span>{:else}{ecrireNombre((v as number[]).reduce((a, b) => a + b, 0))}{/if}
								</output>
								{#if vide}
									<button class="btn petit" type="button" aria-label="{c.libelle} : aucune {de}" onclick={() => saisir(c, [])}>Aucune</button>
								{:else}{@render vider(c)}{/if}
							</div>
						</div>
						<div class="cases">
							{#each c.valeurs as n (n)}
								<label class="bascule">
									<input
										type="checkbox"
										checked={Array.isArray(v) && v.includes(n)}
										onchange={() => basculerCase(c, n)}
									/>
									<span class="chiffres">{ecrireNombre(n)}</span>
								</label>
							{/each}
						</div>
					</fieldset>
				{:else if c.type === 'compteur'}
					{const moins = $derived(voisine(c, -1))}
					{const plus = $derived(voisine(c, 1))}
					{const avis = $derived(horsLimites(c))}
					<div class="tete">
						{#if x.icone}<Badge icone={x.icone} teinte={x.teinte} />{/if}
						<div>
							<h3 class="nom">{@render nomDe(c, x.court)}</h3>
							{#if x.aide && !longue(x.aide)}<p class="aide" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
						</div>
					</div>
					{#if longue(x.aide)}<p class="aide dessous" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
					<div class="compteur" role="group" aria-label="{c.libelle} {de}">
						{#if vide}
							<button class="btn chiffres" type="button" aria-label="0, noter zéro pour {c.libelle} {de}" onclick={() => regler(c, 0)}>0</button>
						{:else}
							<button
								class="btn"
								type="button"
								aria-label="Retirer {unite(c)} à {participant.nom}"
								aria-disabled={moins === null}
								onclick={() => moins !== null && regler(c, moins)}><Icone nom="moins" /></button
							>
						{/if}
						<div class="milieu">
							{@render frappe(c, x.aide, avis, `${c.libelle}, ${de}`)}
							{#if !vide}{@render vider(c)}{/if}
						</div>
						<button
							class="btn"
							type="button"
							aria-label="Ajouter {unite(c)} à {participant.nom}"
							aria-disabled={plus === null}
							onclick={() => plus !== null && regler(c, plus)}><Icone nom="plus" /></button
						>
					</div>
					{#if avis}<p class="aide erreur large" id="{uid}-{c.id}-e">{avis}</p>{/if}
				{:else if c.type === 'nombre'}
					{const avis = $derived(horsLimites(c))}
					<div class="tete">
						{#if x.icone}<Badge icone={x.icone} teinte={x.teinte} />{/if}
						<div class="titre">
							<label class="nom" for="{uid}-{c.id}">{@render nomDe(c, x.court)}<span class="sr">, {de}</span></label>
							{#if x.aide && (place || !longue(x.aide))}<p class={['aide', { sr: place && colonnes > 2 }]} id="{uid}-{c.id}-a">{x.aide}</p>{/if}
							{#if avis}<p class="aide erreur" id="{uid}-{c.id}-e">{avis}</p>{/if}
						</div>
						<div class="efface">{#if !vide && ouverte !== c.id}{@render vider(c)}{/if}</div>
					</div>
					{#if !place && longue(x.aide)}<p class="aide dessous" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
					{@render frappe(c, x.aide, avis)}
				{:else if c.type === 'choix'}
					<fieldset>
						<legend class="nom avec">{#if x.icone}<Badge icone={x.icone} teinte={x.teinte} />{/if}{c.libelle}<span class="sr">, {de}</span></legend>
						{#if !vide}<div class="coin">{@render vider(c)}</div>{/if}
						{#if x.aide}<p class="aide">{x.aide}</p>{/if}
						<div class={['options', { mots: c.options.some((o) => (o.libelle?.length ?? 0) > 3) }]}>
							{#each c.options as o (o.valeur)}
								<label class="bascule">
									<input
										type="radio"
										name="{uid}-{c.id}"
										checked={v === o.valeur}
										onchange={() => saisir(c, o.valeur)}
									/>
									<span class="chiffres">{o.libelle ?? ecrireNombre(o.valeur)}</span>
								</label>
							{/each}
						</div>
					</fieldset>
				{:else}
					<label class={['coche', { grande: champs.length === 1 }]}>
						{#if x.icone}<Badge icone={x.icone} teinte={x.teinte} />{/if}
						<span class="texte">
							<span class="nom">{c.libelle}</span><span class="sr">, {participant.nom}</span>
							{#if x.aide}<span class="aide">{x.aide}</span>{/if}
						</span>
						<input type="checkbox" checked={v === true} onchange={(e) => saisir(c, e.currentTarget.checked)} />
					</label>
				{/if}
			</div>
			{#if c.type === 'nombre' && ouverte === c.id && !paveDessous}{@render pave(c)}{/if}
		{/each}
		{#if paveDessous}
			{#each s.champs.filter((c) => c.type === 'nombre') as c (c.id)}{@render pave(c)}{/each}
		{/if}
		</div>
	</section>
{/each}

{#if calculs.length || partie.feuille.manches !== 1}
	<div class="bilan papier">
		{#if calculs.length}
			<dl>
				{#each calculs as c (c.id)}
					{const v = $derived(resultat?.calculs[c.id] ?? null)}
					<div>
						<dt>{c.libelle}</dt>
						<dd class="chiffres">{v === null ? 'à venir' : ecrireNombre(v)}</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if partie.feuille.manches !== 1}
			<p class="points">
				<span>{participant.nom}, {nomManche(partie.feuille, manche).toLowerCase()}</span>
				<strong class={['chiffres', { rien: resultat?.score == null }]} data-manche>{resultat?.score == null ? 'vide' : `${ecrireNombre(resultat.score)} ${Math.abs(resultat.score) > 1 ? 'points' : 'point'}`}</strong>
			</p>
		{/if}
	</div>
{/if}

{#snippet pave(c: Champ)}
	{const v = $derived(lire(c))}
	{#if c.type === 'nombre'}
		<Pave
			nom="{c.libelle} {de}"
			valeur={typeof v === 'number' ? v : null}
			negatif={(c.min ?? -1) < 0}
			raccourcis={c.raccourcis ?? []}
			changer={(n) => saisir(c, n, fusion)}
			nouvelleFrappe={() => (fusion = nouvelId())}
			cle="{participant.id}|{manche}|{c.id}"
		/>
	{/if}
{/snippet}
{#snippet nomDe(c: Champ, court: string)}
	{#if court !== c.libelle}<span aria-hidden="true">{court}</span><span class="sr">{c.libelle}</span>{:else}{c.libelle}{/if}
{/snippet}
{#snippet frappe(c: Champ, aide: string | undefined, avis: string, nom?: string)}
	<input
		id="{uid}-{c.id}"
		aria-label={nom}
		class={['nombre chiffres', { active: c.type === 'nombre' && ouverte === c.id }]}
		type="text"
		inputmode={c.type === 'compteur' ? 'numeric' : 'none'}
		autocomplete="off"
		enterkeyhint="next"
		placeholder="vide"
		value={texteDe(c)}
		aria-describedby={[aide && `${uid}-${c.id}-a`, avis && `${uid}-${c.id}-e`].filter(Boolean).join(' ') || undefined}
		onfocus={(e) => {
			ouvrir(c);
			if (c.type !== 'compteur') return;
			entree = true;
			e.currentTarget.select();
		}}
		onclick={(e) => {
			/* Le toucher qui donne le focus replace le curseur : on sélectionne de nouveau. */
			if (c.type === 'compteur' && entree) e.currentTarget.select();
			entree = false;
		}}
		oninput={(e) => frapper(c, e.currentTarget)}
		onkeydown={(e) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				valider1(c);
			}
		}}
	/>
{/snippet}
{#snippet vider(c: Champ)}
	<button class="btn nu petit" type="button" aria-label="Vider {c.libelle} {de}" onclick={() => regler(c, null)}>Vider</button>
{/snippet}

<style>
	section {
		padding: 1rem;
	}
	section h2 {
		padding-bottom: 0.75rem;
	}
	.lignes {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		/* Une tuile ouverte pousse son pavé dessous : la suivante remonte à côté d'elle. */
		grid-auto-flow: dense;
		gap: 1rem 0.5rem;
	}
	.tuile {
		margin-bottom: -0.5rem;
	}
	.ligne {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.25rem 0.75rem;
		align-items: center;
		min-width: 0;
	}
	/* La saisie passe sous son nom quand un mot ne tiendrait pas à côté. */
	.ligne.cote-nom {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.cote-nom .tete {
		flex: 1 1 min-content;
	}
	.cote-nom .nom {
		overflow-wrap: break-word;
		hyphens: manual;
	}
	.cote-nom > .aide {
		order: 1;
		flex: 1 0 100%;
	}
	.lignes > :global(.pave) {
		grid-column: 1 / -1;
	}
	.ligne > fieldset,
	.ligne > .coche {
		grid-column: 1 / -1;
	}
	.tete {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}
	.tete > :nth-child(2),
	.titre {
		flex: 1;
		min-width: 0;
	}
	.nom {
		font-family: var(--texte);
		font-size: 1.0625rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 9 3 3;
	}
	.avec {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding-right: 3.25rem;
	}
	.aide {
		display: block;
		font-size: 0.9rem;
		font-weight: 400;
		line-height: 1.3;
		color: var(--encre-2);
	}
	.dessous {
		grid-row: 2;
		grid-column: 1 / -1;
		max-width: none;
	}
	.large {
		grid-column: 1 / -1;
		max-width: none;
	}
	.aide.erreur {
		color: var(--alerte);
	}
	/* Des touches au trait, comme sur un carnet. */
	section .btn,
	section .bascule > span,
	section :global(.pave .btn:not([aria-pressed='true'])) {
		background: transparent;
		border: 1.5px solid var(--trait-doux);
	}
	section .btn:active,
	section :global(.pave .btn:active) {
		background: var(--tapis-creux);
	}
	.petit {
		min-height: 2.75rem;
		min-width: 2.75rem;
	}
	section .btn.nu.petit {
		padding-inline: 0;
		border: 0;
	}

	/* Tuiles : le nombre en grand sous son nom. */
	.tuile {
		grid-column: auto;
		grid-template-columns: minmax(0, 1fr);
		align-content: space-between;
		padding: 0.625rem;
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r2);
	}
	.tuile.seule {
		grid-column: 1 / -1;
	}
	.tuile.ouverte {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
	}
	.tuile .tete {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 2.75rem;
		gap: 0.375rem;
		align-items: center;
	}
	.tuile .titre {
		grid-row: 2;
		grid-column: 1 / -1;
	}
	.tuile .nom {
		font-size: 1rem;
	}
	.tuile .aide {
		font-size: 0.8125rem;
	}
	.efface {
		width: 2.75rem;
		height: 2.75rem;
	}
	.tuile .nombre {
		width: 100%;
		border-color: transparent;
		background: var(--tapis-creux);
		text-align: center;
		box-shadow: none;
	}
	.serree {
		padding: 0.5rem 0.25rem;
		text-align: center;
	}
	.serree .tete {
		grid-template-columns: minmax(0, 1fr);
		justify-items: center;
	}
	.serree .efface {
		display: none;
	}
	.serree .nombre {
		padding-inline: 0;
	}

	.cote {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.bout {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-left: auto;
	}
	.ligne > fieldset {
		position: relative;
	}
	.coin {
		position: absolute;
		top: -0.2rem;
		right: 0;
	}
	/* Les grands chiffres à toucher. */
	.cases {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.5rem;
		padding-top: 0.5rem;
	}
	.cases .bascule > span {
		min-height: 3.75rem;
		font-family: var(--chiffres);
		font-weight: 800;
		font-synthesis: none;
		font-size: 1.75rem;
	}
	section .bascule input:checked + span {
		background: var(--t, var(--choisi));
		border-color: var(--encre);
		color: var(--t-encre, var(--sur-choisi));
	}
	.cases .bascule input:checked + span {
		background: var(--bois);
		border-color: var(--bois);
		color: var(--sur-bois);
	}
	.options .bascule > span {
		font-size: 1.15rem;
		min-width: 0;
		min-height: 3rem;
		padding-inline: 0.25rem;
	}
	.valeur {
		font-size: 1.5rem;
		font-weight: 750;
	}
	.vide {
		font-size: 1rem;
		font-weight: 400;
		color: var(--encre-2);
	}
	.somme {
		font-size: 1.75rem;
		line-height: 1.2;
	}
	.compteur {
		display: grid;
		grid-template-columns: 3.25rem 3.25rem 3.25rem;
		column-gap: 0.25rem;
		align-items: center;
		text-align: center;
	}
	/* Hauteur gardée pour « Vider » : les boutons ne bougent pas quand il apparaît. */
	.milieu {
		display: grid;
		align-content: center;
		justify-items: center;
		min-height: 5.5rem;
	}
	.compteur .nombre {
		width: 3.25rem;
		min-height: 2.75rem;
		padding: 0;
		font-size: 1.5rem;
		text-align: center;
	}
	.compteur > .btn {
		min-width: 44px;
		min-height: 3.25rem;
		padding: 0;
		font-size: 1.15rem;
	}
	.options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(2.75rem, 1fr));
		gap: 0.375rem;
		padding-top: 0.375rem;
	}
	.options.mots {
		grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
	}
	.nombre {
		width: 5.5rem;
		min-height: 3.25rem;
		padding: 0.25rem 0.75rem;
		border: 1.5px solid var(--trait);
		border-radius: var(--r1);
		background: var(--papier);
		font-size: 1.6rem;
		font-weight: 750;
		text-align: right;
	}
	.nombre::placeholder {
		font-size: 1rem;
		font-weight: 400;
		color: var(--encre-2);
		opacity: 1;
	}
	.nombre.active {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
	}
	/* Une case à cocher prend toute la largeur : elle se touche sans viser. */
	.coche {
		padding: 0.625rem 0.75rem;
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r2);
	}
	.coche .texte {
		flex: 1;
		min-width: 0;
	}
	.coche:has(input:checked) {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
		background: var(--tapis-creux);
	}
	.grande {
		min-height: 6rem;
	}
	.grande .nom {
		font-family: var(--lettres);
		font-synthesis: none;
		font-size: 1.5rem;
		font-weight: 400;
	}
	.grande :global(.badge) {
		width: 3.5rem;
		height: 3.5rem;
		font-size: 1.4rem;
		border-radius: 1rem;
	}
	.bilan {
		padding: 1rem;
		display: grid;
		gap: 0.75rem;
	}
	dl {
		margin: 0;
		display: grid;
		gap: 0.375rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.points {
		display: grid;
		gap: 0.25rem;
		max-width: none;
	}
	.points span {
		overflow-wrap: anywhere;
	}
	dl + .points {
		padding-top: 0.75rem;
		border-top: 1px solid var(--trait-doux);
	}
	.points strong {
		font-family: var(--chiffres);
		font-synthesis: none;
		font-size: 2.25rem;
		font-weight: 800;
		line-height: 1.05;
		color: var(--bois);
	}
	.points .rien {
		font-family: var(--texte);
		font-size: 1.25rem;
		color: var(--encre-2);
	}
	/* Points, case et pavé ensemble à l'écran d'un petit téléphone. */
	@media (max-height: 48rem) and (max-width: 63.99rem) {
		.doffice {
			row-gap: 0.5rem;
			--touche: 2.9rem;
		}
		.doffice .coche {
			padding-block: 0.25rem;
		}
		.doffice .coche .aide {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	/* Téléphone couché : les cases à gauche, le pavé à droite. */
	@media (max-height: 26rem) and (min-width: 30rem) {
		section {
			padding: 0.5rem 0.75rem;
		}
		.doffice {
			grid-template-columns: minmax(12rem, 2fr) minmax(0, 3fr);
			align-items: start;
			column-gap: 1rem;
		}
		.doffice .ligne {
			grid-column: 1;
		}
		.doffice > :global(.pave) {
			grid-column: 2;
			grid-row: 1 / span 3;
		}
		.doffice .aide.dessous,
		.doffice :global(.badge) {
			display: none;
		}
	}
	@media (max-width: 24rem) {
		.ligne {
			column-gap: 0.5rem;
		}
		.tete {
			gap: 0.5rem;
		}
	}
	@media (max-width: 21rem) {
		section {
			padding-inline: 0.75rem;
		}
		.ligne:not(.tuile) {
			grid-template-columns: minmax(0, 1fr);
		}
		.compteur {
			flex: 1 0 100%;
			grid-template-columns: minmax(44px, 1fr) auto minmax(44px, 1fr);
		}
		.nombre {
			width: 100%;
		}
	}
</style>
