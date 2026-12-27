<script lang="ts">
	import type { Champ, Partie } from '#lib/moteur/types.ts';
	import { aUneFinale, champsDe, type Manche, type ResultatParticipant, type Resultats } from '#lib/moteur/calcul.ts';
	import { lireSaisie, nomManche } from '#lib/moteur/partie.ts';
	import { ecrireNombre, ecrireValeur } from '#lib/moteur/textes.ts';
	import { champPresente, presentationDe } from '#lib/presentation.ts';
	import Badge from '#lib/composants/Badge.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';
	import Picto from '#lib/composants/Picto.svelte';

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
	const f = $derived(partie.feuille);
	const presentation = $derived(presentationDe(f.id));
	/** Une colonne par joueur, comme sur un carnet. Peu de manches : chacune montre ses lignes. */
	const unique = $derived(f.manches === 1);
	const detail = $derived(unique || (f.manches !== null && f.manches <= 4 && champsDe(f, 0).length > 1));
	const manches = $derived<Manche[]>([
		...Array.from({ length: Math.max(partie.manches, detail && partie.statut !== 'terminee' ? (f.manches ?? 0) : 0) }, (_, i) => i),
		...(aUneFinale(f) ? (['F'] as const) : [])
	]);
	const actuelle = $derived(partie.position);
	const enCours = $derived(partie.statut !== 'terminee');
	const joueurs = $derived(resultats.participants);
	const casDe = (r: ResultatParticipant, m: Manche) => (m === 'F' ? r.finale : r.manches[m]);
	const incomplet = (x: ReturnType<typeof casDe>) => !!x && x.score !== null && x.manquants.length > 0;
	const ici = (r: ResultatParticipant, m: Manche) => enCours && m === actuelle.manche && r.participant.id === actuelle.participant;

	function court(c: Champ, v: ReturnType<typeof lireSaisie>): string {
		return Array.isArray(v) ? ecrireNombre(v.reduce((a, b) => a + b, 0)) : ecrireValeur(c, v);
	}
</script>

{#snippet lignes(m: Manche)}
	{#each champsDe(f, m) as c (c.id)}
		{const x = $derived(champPresente(presentation, c, m))}
		<tr>
			<th scope="row" class="fixe"><span class="qui">{#if x.icone}<Badge icone={x.icone} teinte={x.teinte} petit />{/if}<span>{x.tableau}</span></span></th>
			{#each joueurs as r (r.participant.id)}
				{const v = $derived(lireSaisie(partie, m, r.participant.id, c.id))}
				<td class={{ ici: ici(r, m) }}>
					<button type="button" class="chiffres" aria-label="{c.libelle} de {r.participant.nom} : {ecrireValeur(c, v) || 'vide'}. Corriger" onclick={() => corriger(r.participant.id, m)}
						>{#if c.type === 'case'}{#if v === true}<Picto nom="coche" taille={1.2} />{/if}{:else}{court(c, v)}{/if}</button
					>
				</td>
			{/each}
		</tr>
	{/each}
{/snippet}

{#snippet score(m: Manche, titre: string)}
	<tr class={{ somme: detail }}>
		<th scope="row" class="fixe">{titre}</th>
		{#each joueurs as r (r.participant.id)}
			{const x = $derived(casDe(r, m))}
			{const partiel = $derived(incomplet(x))}
			<td class={{ ici: !detail && ici(r, m) }}>
				<button
					type="button"
					class="chiffres"
					aria-label="{nomManche(f, m)} de {r.participant.nom} : {x?.score == null ? 'vide' : ecrireNombre(x.score)}{partiel ? ', incomplet' : ''}. Corriger"
					onclick={() => corriger(r.participant.id, m)}>{x?.score == null ? '' : ecrireNombre(x.score)}{#if partiel}<span class="partiel">…</span>{/if}</button
				>
			</td>
		{/each}
	</tr>
{/snippet}

<!-- Une zone qui défile doit pouvoir recevoir le focus au clavier. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['defile', { simple: !detail }]} role="region" aria-labelledby="{uid}-l" tabindex="0">
	<table>
		<caption id="{uid}-l">
			<span class="legende">Scores de {f.nom}. Touchez une case pour la corriger.</span>
		</caption>
		<thead>
			<tr>
				<th scope="col" class="fixe">{f.mode === 'equipes' ? 'Équipes' : 'Joueurs'}</th>
				{#each joueurs as r (r.participant.id)}
					{const p = $derived(r.participant)}
					<th scope="col" class={['joueur', { retire: p.retire }]}>
						<Jeton {...p} /><span class="nom">{p.nom}{#if p.retire}<small> (retiré)</small>{/if}</span>
					</th>
				{/each}
			</tr>
		</thead>
		{#if detail}
			{#each manches as m (m)}
				<tbody>
					{#if !unique}
						<tr class="manche">
							<th scope="rowgroup" colspan={joueurs.length + 1}>
								<span class="legende-manche">{nomManche(f, m)}{#if m !== 'F' && presentation.regles?.[m]}<small>, {presentation.regles[m]!.toLowerCase()}</small>{/if}</span>
							</th>
						</tr>
					{/if}
					{@render lignes(m)}
					{#if !unique && m !== 'F'}{@render score(m, 'Total')}{/if}
				</tbody>
			{/each}
		{:else}
			<tbody>
				{#each manches as m (m)}{@render score(m, m !== 'F' && presentation.regles?.[m] ? presentation.regles[m]! : nomManche(f, m))}{/each}
			</tbody>
		{/if}
		<tfoot>
			<tr class="partie">
				<th scope="row" class="fixe">Partie</th>
				{#each joueurs as r (r.participant.id)}
					<td class={['chiffres', { retire: r.participant.retire }]}>{#if r.total === null}<span class="sr">aucun score</span>{:else}{ecrireNombre(r.total)}{/if}</td>
				{/each}
			</tr>
			{#if joueurs.length > 1}
				<tr class="rang-ligne">
					<th scope="row" class="fixe">Rang</th>
					{#each joueurs as r (r.participant.id)}
						<td class="chiffres">{#if r.participant.retire || r.total === null}<span class="sr">non classé</span>{:else}{r.rang}{#if r.exAequo}<small> ex.</small>{/if}{/if}</td>
					{/each}
				</tr>
			{/if}
		</tfoot>
	</table>
</div>
{#if !unique && joueurs.some((r) => manches.some((m) => incomplet(casDe(r, m))))}
	<p class="discret note">Les points de suspension signalent une manche incomplète.</p>
{/if}

<style>
	.defile {
		position: relative;
		overflow-x: auto;
		background: var(--papier);
		border-radius: var(--r2);
		padding-bottom: 0.5rem;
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
		padding: 0.75rem 0.75rem 0.25rem;
		max-width: calc(100vw - 2 * var(--gouttiere));
		font-size: 0.9rem;
	}
	th,
	td {
		padding: 0.25rem;
		text-align: center;
	}
	.fixe {
		padding-left: 0.75rem;
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--papier);
		text-align: left;
		width: 9rem;
		min-width: 7.5rem;
		max-width: 11rem;
		line-height: 1.2;
		font-weight: 600;
		overflow-wrap: anywhere;
		hyphens: auto;
	}
	thead th {
		vertical-align: bottom;
		padding-bottom: 0.5rem;
		border-bottom: 2px solid var(--encre);
	}
	.joueur {
		min-width: 3.75rem;
	}
	.joueur :global(.jeton) {
		margin-inline: auto;
	}
	.nom {
		font-size: 0.875rem;
		line-height: 1.15;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		padding-top: 0.25rem;
	}
	.qui {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.manche th {
		padding: 0.9rem 0.75rem 0.15rem;
		text-align: left;
		font-size: 1.05rem;
		font-weight: 780;
	}
	.legende-manche {
		position: sticky;
		left: 0.75rem;
	}
	.manche small {
		color: var(--encre-2);
	}
	.somme th,
	.somme td {
		border-top: 1px solid var(--trait-doux);
		font-weight: 800;
	}
	td:has(button) {
		padding: 0.125rem;
	}
	button {
		display: grid;
		grid-auto-flow: column;
		place-content: center;
		width: 100%;
		min-width: 3rem;
		min-height: 2.75rem;
		border: 1.5px solid transparent;
		border-radius: var(--r1);
		background: none;
		padding: 0.25rem;
		font-weight: inherit;
	}
	/* Une case vide se voit : un point au milieu. */
	button:empty::before {
		content: '';
		width: 0.25rem;
		height: 0.25rem;
		border-radius: 50%;
		background: var(--trait);
	}
	button:hover {
		border-color: var(--trait);
	}
	td.ici button {
		background: var(--tapis-creux);
	}
	:not(.somme) > td {
		font-weight: 600;
	}
	/* Le total de la partie, dans la couleur du jeu. */
	.partie th,
	.partie td {
		background: var(--bois);
		color: var(--sur-bois);
		padding-block: 0.6rem;
	}
	.partie td {
		font-family: var(--chiffres);
		font-synthesis: none;
		font-size: 1.6rem;
		font-weight: 800;
		line-height: 1.1;
	}
	.partie th {
		font-weight: 800;
	}
	.partie td:last-child {
		border-radius: 0 var(--r1) var(--r1) 0;
	}
	.rang-ligne > * {
		padding-top: 0.5rem;
	}
	.retire .nom,
	td.retire {
		text-decoration: line-through;
	}
	small {
		font-weight: 400;
	}
	/* Quatre joueurs sans défiler sur un petit téléphone. */
	@media (max-width: 29.99rem) {
		.fixe {
			width: 7rem;
			min-width: 7rem;
			padding-left: 0.5rem;
		}
		.simple .fixe {
			width: 6rem;
			min-width: 6rem;
		}
		.qui {
			gap: 0.375rem;
		}
		.joueur {
			min-width: 3.25rem;
		}
		th,
		td {
			padding-inline: 0.125rem;
		}
		.partie td {
			font-size: 1.35rem;
		}
	}
	@media (min-width: 64rem) {
		.defile {
			min-width: min(28rem, 100%);
			max-width: 100%;
		}
	}
	.note {
		padding: 0.5rem 0.75rem;
		font-size: 0.9rem;
	}
</style>
