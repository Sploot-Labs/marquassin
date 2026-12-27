<script lang="ts">
	import { ecrireNombre } from '#lib/moteur/textes.ts';
	import Icone from '#lib/composants/Icone.svelte';

	let {
		nom,
		valeur,
		negatif,
		raccourcis,
		changer,
		nouvelleFrappe,
		cle
	}: {
		nom: string;
		valeur: number | null;
		negatif: boolean;
		raccourcis: number[];
		changer: (n: number | null) => void;
		nouvelleFrappe: () => void;
		/** Change avec la case visée : la frappe suivante remplace la valeur. */
		cle: string;
	} = $props();

	let texte = $state('');
	let entamee = $state(false);
	let moins = $state(false);
	$effect(() => {
		void cle;
		entamee = false;
		moins = false;
	});

	function publier(t: string) {
		texte = t;
		entamee = true;
		changer(t === '' ? null : Number(t) * (moins ? -1 : 1));
	}
	function chiffre(n: number) {
		/* Revenir sur une case déjà remplie : le premier chiffre la remplace. */
		if (!entamee) {
			nouvelleFrappe();
			if (valeur !== null) moins = false;
			texte = '';
		}
		const t = `${texte === '0' ? '' : texte}${n}`;
		if (t.length <= 6) publier(t);
	}
	function effacer() {
		if (!entamee) {
			nouvelleFrappe();
			moins = (valeur ?? 0) < 0;
			texte = valeur === null ? '' : String(Math.abs(valeur));
		}
		publier(texte.slice(0, -1));
		if (texte === '') moins = false;
	}
	function signe() {
		if (!entamee && valeur !== null) {
			nouvelleFrappe();
			moins = valeur >= 0;
			publier(String(Math.abs(valeur)));
		} else {
			moins = !moins;
			if (texte !== '') publier(texte);
		}
	}
	function ajouter(n: number) {
		nouvelleFrappe();
		entamee = false;
		changer((valeur ?? 0) + n);
	}
</script>

<div class="pave" role="group" aria-label="Pavé numérique, {nom}">
	{#if raccourcis.length}
		<div class="raccourcis">
			{#each raccourcis as r (r)}
				<button class="btn chiffres" type="button" aria-label="+{r} à {nom}" onclick={() => ajouter(r)}
					>+{ecrireNombre(r)}</button
				>
			{/each}
		</div>
	{/if}
	{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as n (n)}
		<button class="btn chiffres" type="button" onclick={() => chiffre(n)}>{n}</button>
	{/each}
	{#if negatif}
		<button class="btn" type="button" aria-pressed={valeur === null || entamee ? moins : valeur < 0} aria-label="Nombre négatif" onclick={signe}>+/−</button>
	{:else}<span></span>{/if}
	<button class="btn chiffres" type="button" onclick={() => chiffre(0)}>0</button>
	<button class="btn" type="button" aria-label="Effacer le dernier chiffre" onclick={effacer}><Icone nom="effacer" /></button>
</div>

<style>
	.pave {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.375rem;
		width: 100%;
		margin-left: auto;
		padding-top: 0.375rem;
		/* Amené près de la barre du bas, il laisse voir la case remplie au-dessus. */
		scroll-margin-bottom: -1rem;
	}
	.btn {
		font-size: 1.5rem;
		min-height: var(--touche, 3.5rem);
		min-width: 0;
		padding: 0.25rem;
	}
	.btn[aria-pressed='true'] {
		background: var(--choisi);
		border-color: var(--choisi);
		color: var(--sur-choisi);
	}
	.raccourcis {
		grid-column: 1 / -1;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 0.375rem;
	}
	.raccourcis .btn {
		font-size: 1.1rem;
	}
	/* Téléphone couché : deux rangées de six. */
	@media (max-height: 26rem) and (min-width: 30rem) {
		.pave {
			grid-template-columns: repeat(6, minmax(0, 1fr));
			padding-top: 0;
		}
		.btn {
			min-height: 2.75rem;
			font-size: 1.25rem;
		}
	}
</style>
