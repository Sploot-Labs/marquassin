<script lang="ts">
	import type { Champ, ChampCompteur, Participant, Partie, Valeur } from '#lib/moteur/types.ts';
	import { champsDe, type ResultatCase } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nouvelId } from '#lib/moteur/partie.ts';
	import { ecrireNombre } from '#lib/moteur/textes.ts';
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
	const nombres = $derived(champs.filter((c) => c.type === 'nombre'));
	/** Case dont le pavé est ouvert. S'il n'y a qu'un nombre, il l'est d'office. */
	let active = $state<string | null>(null);
	let fusion = $state('');
	const ouverte = $derived(active ?? (champs.length <= 2 && nombres.length === 1 ? nombres[0]!.id : null));

	const calculs = $derived(
		(partie.feuille.calculs ?? []).filter(
			(c) => (c.portee ?? 'manche') === (manche === 'F' ? 'partie' : 'manche')
		)
	);
	const de = $derived(`de ${participant.nom}`);
	const lire = (c: Champ) => lireSaisie(partie, manche, participant.id, c.id);

	function ouvrir(c: Champ) {
		if (active === c.id && fusion) return;
		active = c.id;
		fusion = nouvelId();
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
		const i = nombres.findIndex((x) => x.id === c.id);
		const suivante = nombres[i + 1];
		if (suivante) document.getElementById(`${uid}-${suivante.id}`)?.focus();
		else valider();
	}

	function valeurs(c: ChampCompteur): number[] | null {
		return c.valeurs ?? null;
	}
	function voisine(c: ChampCompteur, sens: 1 | -1): number | null {
		const v = lire(c);
		const liste = valeurs(c);
		const min = liste?.[0] ?? c.min ?? -Infinity;
		if (typeof v !== 'number') {
			if (sens === -1) return null;
			return liste ? (liste.find((x) => x > 0) ?? liste[0]!) : Math.max(1, Number.isFinite(min) ? min : 1);
		}
		if (liste) {
			const i = liste.indexOf(v) + sens;
			return liste[i] ?? null;
		}
		const n = v + sens;
		return n < min || n > (c.max ?? Infinity) ? null : n;
	}
	const unite = (c: Champ) => c.unite ?? `un point à ${c.libelle}`;
	const horsLimites = (c: Champ) => {
		const v = lire(c);
		if (c.type !== 'nombre' || typeof v !== 'number') return '';
		if (c.min !== undefined && v < c.min) return `Inhabituel : le minimum est ${ecrireNombre(c.min)}.`;
		if (c.max !== undefined && v > c.max) return `Inhabituel : le maximum est ${ecrireNombre(c.max)}.`;
		return '';
	};
	function basculerCase(c: Champ, n: number) {
		const v = lire(c);
		const l = Array.isArray(v) ? v : [];
		saisir(c, l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b));
	}
</script>

{#each sections as s, i (s.nom + i)}
	<section class="papier" aria-labelledby={s.nom ? `${uid}-s${i}` : undefined} aria-label={s.nom ? undefined : `Points ${de}`}>
		{#if s.nom}<h2 id="{uid}-s{i}">{s.nom}</h2>{/if}
		{#each s.champs as c (c.id)}
			{const v = $derived(lire(c))}
			{const vide = $derived(v === null)}
			<div class="ligne">
				{#if c.type === 'cases'}
					<fieldset class="paire">
						<legend class="nom">{c.libelle}<span class="sr">, {de}</span></legend>
						<div class="cote">
							{#if c.aide}<p class="aide">{c.aide}</p>{/if}
							<output class="valeur somme chiffres">
								{#if vide}<span class="vide">vide</span>{:else}{ecrireNombre((v as number[]).reduce((a, b) => a + b, 0))}{/if}
							</output>
							{#if vide}
								<button class="btn petit" type="button" aria-label="{c.libelle} : aucune {de}" onclick={() => saisir(c, [])}>Aucune</button>
							{:else}{@render vider(c)}{/if}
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
					<div class="cote">
						<h3 class="nom">{c.libelle}</h3>
						{#if c.aide}<p class="aide">{c.aide}</p>{/if}
					</div>
					<div class="compteur" role="group" aria-label="{c.libelle} {de}">
						{#if vide}
							<button class="btn chiffres" type="button" aria-label="0, noter zéro pour {c.libelle} {de}" onclick={() => saisir(c, 0)}>0</button>
						{:else}
							<button
								class="btn"
								type="button"
								aria-label="Retirer {unite(c)} à {participant.nom}"
								aria-disabled={moins === null}
								onclick={() => moins !== null && saisir(c, moins)}><Icone nom="moins" /></button
							>
						{/if}
						<div class="milieu">
							<output class="valeur chiffres">
								{#if vide}<span class="vide">vide</span>{:else}{ecrireNombre(v as number)}{/if}
							</output>
							{#if !vide}{@render vider(c)}{/if}
						</div>
						<button
							class="btn"
							type="button"
							aria-label="Ajouter {unite(c)} à {participant.nom}"
							aria-disabled={plus === null}
							onclick={() => plus !== null && saisir(c, plus)}><Icone nom="plus" /></button
						>
					</div>
				{:else if c.type === 'nombre'}
					{const avis = $derived(horsLimites(c))}
					<div class="cote">
						<div class="titre">
							<label class="nom" for="{uid}-{c.id}">{c.libelle}<span class="sr">, {de}</span></label>
							{#if !vide && ouverte !== c.id}{@render vider(c)}{/if}
						</div>
						{#if c.aide}<p class="aide" id="{uid}-{c.id}-a">{c.aide}</p>{/if}
						{#if avis}<p class="aide erreur" id="{uid}-{c.id}-e">{avis}</p>{/if}
					</div>
					<input
						id="{uid}-{c.id}"
						class={['nombre chiffres', { active: ouverte === c.id }]}
						type="text"
						inputmode="none"
						autocomplete="off"
						enterkeyhint="next"
						placeholder="vide"
						value={texteDe(c)}
						aria-describedby={[c.aide && `${uid}-${c.id}-a`, avis && `${uid}-${c.id}-e`].filter(Boolean).join(' ') || undefined}
						onfocus={() => ouvrir(c)}
						oninput={(e) => frapper(c, e.currentTarget)}
						onkeydown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								valider1(c);
							}
						}}
					/>
					{#if ouverte === c.id}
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
				{:else if c.type === 'choix'}
					<fieldset>
						<legend class="nom">{c.libelle}<span class="sr">, {de}</span></legend>
						{#if !vide}<div class="coin">{@render vider(c)}</div>{/if}
						{#if c.aide}<p class="aide">{c.aide}</p>{/if}
						<div class="options">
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
					<label class="coche">
						<input type="checkbox" checked={v === true} onchange={(e) => saisir(c, e.currentTarget.checked)} />
						<span>
							<span class="nom">{c.libelle}</span><span class="sr">, {participant.nom}</span>
							{#if c.aide}<span class="aide">{c.aide}</span>{/if}
						</span>
					</label>
				{/if}
			</div>
		{/each}
	</section>
{/each}

{#if calculs.length}
	<dl class="calculs">
		{#each calculs as c (c.id)}
			{const v = $derived(resultat?.calculs[c.id] ?? null)}
			<div>
				<dt>{c.libelle}</dt>
				<dd class="chiffres">{v === null ? 'à venir' : ecrireNombre(v)}</dd>
			</div>
		{/each}
	</dl>
{/if}

{#snippet vider(c: Champ)}
	<button class="btn nu petit" type="button" aria-label="Vider {c.libelle} {de}" onclick={() => saisir(c, null)}>Vider</button>
{/snippet}

<style>
	section {
		padding: 0.25rem 0.75rem;
	}
	section h2 {
		padding-top: 0.75rem;
	}
	.ligne {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.25rem 0.75rem;
		align-items: center;
		padding-block: 0.625rem;
	}
	.ligne + .ligne {
		border-top: 1px solid var(--trait-doux);
	}
	.ligne > fieldset,
	.ligne > .coche {
		grid-column: 1 / -1;
	}
	.nom {
		font-family: var(--texte);
		font-size: 1.0625rem;
		font-weight: 700;
		line-height: 1.25;
	}
	.aide {
		display: block;
		font-size: 0.9rem;
		line-height: 1.3;
		color: var(--encre-2);
	}
	.aide.erreur {
		color: var(--alerte);
	}
	.petit {
		min-height: 2.75rem;
		min-width: 2.75rem;
	}
	.nu.petit {
		padding-inline: 0;
	}
	.paire {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.25rem 0.75rem;
		align-items: center;
	}
	.paire legend {
		/* Sort la légende de sa position imposée : elle devient une cellule. */
		float: left;
		align-self: end;
	}
	.paire .cote {
		grid-column: 1;
		align-self: start;
	}
	.paire .cases {
		grid-area: 1 / 2 / span 2;
	}
	/* La place de « Vider » est gardée : rien ne bouge sous le doigt quand il apparaît. */
	.titre {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 2.75rem;
		align-items: center;
		column-gap: 0.5rem;
		min-height: 2.75rem;
	}
	.ligne > fieldset {
		position: relative;
	}
	.coin {
		position: absolute;
		top: -0.5rem;
		right: 0;
	}
	.cases {
		display: grid;
		grid-template-columns: repeat(3, 3.25rem);
		gap: 0.375rem;
	}
	.cases .bascule span,
	.options .bascule span {
		font-size: 1.15rem;
	}
	.options .bascule span {
		min-width: 0;
		padding-inline: 0.1rem;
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
		display: block;
		font-size: 1.9rem;
		line-height: 1.2;
	}
	.compteur {
		display: grid;
		grid-template-columns: minmax(44px, 3.25rem) minmax(2.75rem, auto) minmax(44px, 3.25rem);
		column-gap: 0.25rem;
		align-items: center;
		text-align: center;
	}
	/* Hauteur gardée pour « Vider » : les boutons ne bougent pas quand il apparaît. */
	.milieu {
		display: grid;
		align-content: center;
		justify-items: center;
		min-height: 4.5rem;
	}
	.milieu .valeur {
		line-height: 1.15;
	}
	.compteur > .btn {
		min-width: 44px;
		min-height: 3.25rem;
		padding: 0;
		font-size: 1.15rem;
	}
	.options {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr));
		max-width: 26rem;
		gap: 0.375rem;
		padding-top: 0.375rem;
	}
	.nombre {
		width: 6.5rem;
		min-height: 3.25rem;
		padding: 0.25rem 0.75rem;
		border: 2px solid var(--trait);
		border-radius: 0.5rem;
		background: var(--papier);
		font-size: 1.5rem;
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
		border-color: var(--encre);
		box-shadow: inset 0 -0.3rem 0 var(--cadre);
	}
	.calculs {
		margin: 0;
		padding: 0.625rem 0.75rem;
		background: var(--tapis-creux);
		border-radius: 0.375rem;
		display: grid;
		gap: 0.375rem;
	}
	.calculs div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.calculs dd {
		margin: 0;
		font-weight: 700;
	}
	@media (max-width: 20rem) {
		section {
			padding-inline: 0.5rem;
		}
		.compteur {
			grid-template-columns: minmax(44px, 1fr) auto minmax(44px, 1fr);
		}
		.paire,
		.ligne {
			grid-template-columns: minmax(0, 1fr);
		}
		.paire .cases {
			grid-area: auto;
		}
	}
</style>
