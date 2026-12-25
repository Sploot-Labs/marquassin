<script lang="ts">
	import type { Partie } from '#lib/moteur/types.ts';
	import { aUneFinale, champsDe, type Manche, type Resultats } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nomManche } from '#lib/moteur/partie.ts';
	import { ecrireNombre, ecrireValeur } from '#lib/moteur/textes.ts';
	import Jeton from '#lib/composants/Jeton.svelte';

	let {
		partie,
		resultats,
		corriger
	}: {
		partie: Partie;
		resultats: Resultats;
		corriger: (participant: string, manche: Manche) => void;
	} = $props();

	const uid = $props.id();
	/** Une seule manche : on détaille les catégories. Sinon, une colonne par manche. */
	const detail = $derived(partie.feuille.manches === 1);
	const manches = $derived<Manche[]>([
		...Array.from({ length: partie.manches }, (_, i) => i),
		...(aUneFinale(partie.feuille) ? (['F'] as const) : [])
	]);
	const actuelle = $derived(partie.position);
</script>

<!-- Une zone qui défile doit pouvoir recevoir le focus au clavier. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="defile" role="region" aria-labelledby="{uid}-l" tabindex="0">
	<table>
		<caption id="{uid}-l">
			<span class="legende">Scores de {partie.feuille.nom}. Touchez une case pour la corriger.</span>
		</caption>
		<thead>
			<tr>
				<th scope="col" class="fixe">Joueur</th>
				<th scope="col">Total</th>
				<th scope="col">Rang</th>
				{#if detail}
					{#each partie.feuille.champs as c (c.id)}<th scope="col" class="cat">{c.libelle}</th>{/each}
				{:else}
					{#each manches as m (m)}
						<th scope="col" class={{ ici: m === actuelle.manche }}>
							{#if m === 'F'}Fin{:else}<abbr title={nomManche(partie.feuille, m)}
									>{(partie.feuille.nomManche ?? 'Manche').charAt(0)}{m + 1}</abbr
								>{/if}
						</th>
					{/each}
				{/if}
			</tr>
		</thead>
		<tbody>
			{#each resultats.participants as r (r.participant.id)}
				{const p = $derived(r.participant)}
				<tr class={{ retire: p.retire }}>
					<th scope="row" class="fixe">
						<span class="qui"><Jeton {...p} /><span class="nom">{p.nom}{#if p.retire}<small> (retiré)</small>{/if}</span></span>
					</th>
					<td class="total chiffres">{#if r.total === null}<span class="sr">aucun score</span>{:else}{ecrireNombre(r.total)}{/if}</td>
					<td class="chiffres">{#if p.retire || r.total === null}<span class="sr">non classé</span>{:else}{r.rang}{#if r.exAequo}<small> ex.</small>{/if}{/if}</td>
					{#if detail}
						{#each partie.feuille.champs as c (c.id)}
							{const m = $derived(c.portee === 'partie' ? 'F' : 0)}
							{const texte = $derived(ecrireValeur(c, lireSaisie(partie, m, p.id, c.id)))}
							<td>
								<button type="button" class="chiffres" aria-label="{c.libelle} de {p.nom} : {texte || 'vide'}. Corriger" onclick={() => corriger(p.id, m)}>{texte}</button>
							</td>
						{/each}
					{:else}
						{#each manches as m (m)}
							{const x = $derived(m === 'F' ? r.finale : r.manches[m])}
							{const partiel = $derived(x && x.score !== null && x.manquants.length > 0)}
							<td class={{ ici: m === actuelle.manche && p.id === actuelle.participant }}>
								<button
									type="button"
									class="chiffres"
									aria-label="{nomManche(partie.feuille, m)} de {p.nom} : {x?.score == null ? 'vide' : ecrireNombre(x.score)}{partiel ? ', incomplet' : ''}. Corriger"
									onclick={() => corriger(p.id, m)}
									>{x?.score == null ? '' : ecrireNombre(x.score)}{#if partiel}<span class="partiel">…</span>{/if}</button
								>
							</td>
						{/each}
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
{#if !detail && champsDe(partie.feuille, 0).length > 1}
	<p class="discret note">Les points de suspension signalent une manche incomplète.</p>
{/if}

<style>
	.defile {
		position: relative;
		overflow-x: auto;
		background: var(--papier);
		border-radius: 0.375rem;
	}
	table {
		border-collapse: separate;
		border-spacing: 0;
		width: 100%;
	}
	caption {
		text-align: left;
		color: var(--encre-2);
	}
	/* Reste lisible en entier quand le tableau dépasse l'écran. */
	.legende {
		display: inline-block;
		position: sticky;
		left: 0;
		padding: 0.75rem;
		max-width: calc(100vw - 2 * var(--gouttiere));
	}
	th,
	td {
		padding: 0.25rem 0.5rem;
		text-align: right;
		border-top: 1px solid var(--trait-doux);
	}
	thead th {
		font-size: 0.9rem;
		vertical-align: bottom;
		border-top: 0;
	}
	.cat {
		min-width: 5.25rem;
		line-height: 1.15;
	}
	.fixe {
		padding-left: 0.75rem;
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--papier);
		text-align: left;
		width: 9.5rem;
		min-width: 9.5rem;
		max-width: 9.5rem;
		border-right: 2px solid var(--trait);
	}
	.qui {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.nom {
		line-height: 1.15;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
	.total {
		font-size: 1.3rem;
		font-weight: 800;
	}
	td:has(button) {
		padding: 0.125rem;
	}
	button {
		width: 100%;
		min-width: 3rem;
		min-height: 2.75rem;
		border: 0;
		border-radius: 0.25rem;
		background: none;
		text-align: right;
		padding: 0.25rem 0.4rem;
		font-weight: 600;
	}
	button:hover {
		text-decoration: underline;
	}
	td.ici button {
		box-shadow: inset 0 -0.25rem 0 var(--cadre);
	}
	th.ici {
		text-decoration: underline;
		text-decoration-thickness: 0.2em;
		text-decoration-color: var(--cadre);
	}
	abbr {
		text-decoration: none;
	}
	.retire .nom,
	.retire .total {
		text-decoration: line-through;
	}
	small {
		font-weight: 400;
	}
	@media (min-width: 64rem) {
		/* Sur grand écran, les colonnes restent près des noms. */
		.defile {
			width: fit-content;
			min-width: min(28rem, 100%);
			max-width: 100%;
		}
	}
	.note {
		padding: 0.5rem 0.75rem;
		font-size: 0.9rem;
	}
</style>
