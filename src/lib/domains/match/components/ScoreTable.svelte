<script lang="ts">
	import { fieldsOf, formatValue, hasFinalRound, roundName } from '#lib/domains/games/model/fields.ts';
	import { fieldLook, lookOf } from '#lib/domains/games/model/look.ts';
	import type { Field, Round } from '#lib/domains/games/model/sheet.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match } from '../model/match.ts';
	import { readEntry } from '../model/play.ts';
	import type { ParticipantResult, Results } from '../model/scoring.ts';
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import Token from '#lib/domains/players/components/Token.svelte';
	import Pictogram from '#lib/domains/games/components/Pictogram.svelte';

	let {
		match,
		results,
		onCorrect
	}: {
		match: Match;
		results: Results;
		onCorrect: (participant: string, round: Round) => void;
	} = $props();

	const uid = $props.id();
	const f = $derived(match.feuille);
	const look = $derived(lookOf(f.id));
	/** One column per player, as in a notebook. Few rounds: each one shows its lines. */
	const singleRound = $derived(f.manches === 1);
	const detailed = $derived(singleRound || (f.manches !== null && f.manches <= 4 && fieldsOf(f, 0).length > 1));
	const rounds = $derived<Round[]>([
		...Array.from({ length: Math.max(match.manches, detailed && match.statut !== 'terminee' ? (f.manches ?? 0) : 0) }, (_, i) => i),
		...(hasFinalRound(f) ? (['F'] as const) : [])
	]);
	const current = $derived(match.position);
	const ongoing = $derived(match.statut !== 'terminee');
	const players = $derived(results.participants);
	const cellOf = (r: ParticipantResult, m: Round) => (m === 'F' ? r.final : r.rounds[m]);
	const isIncomplete = (x: ReturnType<typeof cellOf>) => !!x && x.score !== null && x.missing.length > 0;
	const isCurrent = (r: ParticipantResult, m: Round) => ongoing && m === current.manche && r.participant.id === current.participant;

	function shortText(c: Field, v: ReturnType<typeof readEntry>): string {
		return Array.isArray(v) ? formatNumber(v.reduce((a, b) => a + b, 0)) : formatValue(c, v);
	}
</script>

{#snippet detailRows(m: Round)}
	{#each fieldsOf(f, m) as c (c.id)}
		{const x = $derived(fieldLook(look, c, m))}
		<tr>
			<th scope="row" class="fixe"><span class="qui">{#if x.icone}<Badge icon={x.icone} tint={x.teinte} small />{/if}<span>{x.tableau}</span></span></th>
			{#each players as r (r.participant.id)}
				{const v = $derived(readEntry(match, m, r.participant.id, c.id))}
				<td class={{ ici: isCurrent(r, m) }}>
					<button type="button" class="chiffres" aria-label="{c.libelle} de {r.participant.nom} : {formatValue(c, v) || 'vide'}. Corriger" onclick={() => onCorrect(r.participant.id, m)}
						>{#if c.type === 'case'}{#if v === true}<Pictogram name="coche" size={1.2} />{/if}{:else}{shortText(c, v)}{/if}</button
					>
				</td>
			{/each}
		</tr>
	{/each}
{/snippet}

{#snippet scoreRow(m: Round, title: string)}
	<tr class={{ somme: detailed }}>
		<th scope="row" class="fixe">{title}</th>
		{#each players as r (r.participant.id)}
			{const x = $derived(cellOf(r, m))}
			{const partial = $derived(isIncomplete(x))}
			<td class={{ ici: !detailed && isCurrent(r, m) }}>
				<button
					type="button"
					class="chiffres"
					aria-label="{roundName(f, m)} de {r.participant.nom} : {x?.score == null ? 'vide' : formatNumber(x.score)}{partial ? ', incomplet' : ''}. Corriger"
					onclick={() => onCorrect(r.participant.id, m)}>{x?.score == null ? '' : formatNumber(x.score)}{#if partial}<span class="partiel">…</span>{/if}</button
				>
			</td>
		{/each}
	</tr>
{/snippet}

<!-- An area that scrolls must be able to receive keyboard focus. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['defile', { simple: !detailed }]} role="region" aria-labelledby="{uid}-l" tabindex="0">
	<table>
		<caption id="{uid}-l">
			<span class="legende">Scores de {f.nom}. Touchez une case pour la corriger.</span>
		</caption>
		<thead>
			<tr>
				<th scope="col" class="fixe">{f.mode === 'equipes' ? 'Équipes' : 'Joueurs'}</th>
				{#each players as r (r.participant.id)}
					{const p = $derived(r.participant)}
					<th scope="col" class={['joueur', { retire: p.retire }]}>
						<Token {...p} /><span class="nom">{p.nom}{#if p.retire}<small> (retiré)</small>{/if}</span>
					</th>
				{/each}
			</tr>
		</thead>
		{#if detailed}
			{#each rounds as m (m)}
				<tbody>
					{#if !singleRound}
						<tr class="manche">
							<th scope="rowgroup" colspan={players.length + 1}>
								<span class="legende-manche">{roundName(f, m)}{#if m !== 'F' && look.regles?.[m]}<small>, {look.regles[m]!.toLowerCase()}</small>{/if}</span>
							</th>
						</tr>
					{/if}
					{@render detailRows(m)}
					{#if !singleRound && m !== 'F'}{@render scoreRow(m, 'Total')}{/if}
				</tbody>
			{/each}
		{:else}
			<tbody>
				{#each rounds as m (m)}{@render scoreRow(m, m !== 'F' && look.regles?.[m] ? look.regles[m]! : roundName(f, m))}{/each}
			</tbody>
		{/if}
		<tfoot>
			<tr class="partie">
				<th scope="row" class="fixe">Partie</th>
				{#each players as r (r.participant.id)}
					<td class={['chiffres', { retire: r.participant.retire }]}>{#if r.total === null}<span class="sr">aucun score</span>{:else}{formatNumber(r.total)}{/if}</td>
				{/each}
			</tr>
			{#if players.length > 1}
				<tr class="rang-ligne">
					<th scope="row" class="fixe">Rang</th>
					{#each players as r (r.participant.id)}
						<td class="chiffres">{#if r.participant.retire || r.total === null}<span class="sr">non classé</span>{:else}{r.rank}{#if r.tied}<small> ex.</small>{/if}{/if}</td>
					{/each}
				</tr>
			{/if}
		</tfoot>
	</table>
</div>
{#if !singleRound && players.some((r) => rounds.some((m) => isIncomplete(cellOf(r, m))))}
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
	/* Stays fully readable when the table is larger than the screen. */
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
	/* An empty cell can be seen: a dot in the middle. */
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
	/* The total of the match, in the colour of the game. */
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
	/* Four players without scrolling on a small phone. */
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
