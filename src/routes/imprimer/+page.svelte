<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { fieldsOf, formatValue, hasFinalRound, isShown, roundName } from '#lib/domains/games/model/fields.ts';
	import type { Box } from '#lib/domains/games/model/game-file.ts';
	import type { Round, Sheet } from '#lib/domains/games/model/sheet.ts';
	import { loadBox, loadSheet } from '#lib/domains/games/services/catalog.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { readEntry } from '#lib/domains/match/model/play.ts';
	import { computeScores } from '#lib/domains/match/model/scoring.ts';
	import { resultSentence } from '#lib/domains/match/model/text.ts';
	import { instruction, planLayout, sheetContent } from '#lib/domains/print/model/layout.ts';
	import { catalogue } from '#lib/generated/catalogue.ts';
	import { formatDate, formatNumber } from '#lib/shared/model/text.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import BoxSheet from '#lib/domains/print/components/BoxSheet.svelte';

	let match = $state.raw<Match | null>(null);
	let sheet = $state.raw<Sheet | null>(null);
	let custom = $state.raw<{ id: string; nom: string }[]>([]);
	let gameId = $state('pixies');
	let players = $state(4);
	let rounds = $state(10);
	let paperChoice = $state<'boite' | 'A4' | 'A5'>('boite');
	/** A played match is printed on a whole page; a blank sheet goes in the box. */
	const inBox = $derived(!match && paperChoice === 'boite');
	const paper = $derived(paperChoice === 'A5' ? 'A5' : 'A4');
	let boxLength = $state<number | null>(null);
	let boxWidth = $state<number | null>(null);
	let plain = $state(false);
	let frameWidth = $state(0);
	/** Without an explicit choice, the orientation follows the number of columns. */
	let chosenOrientation = $state<'portrait' | 'landscape' | null>(null);
	const orientation = $derived(chosenOrientation ?? ((match ? match.participants.length : players) > 5 ? 'landscape' : 'portrait'));
	let error = $state('');

	let box = $state.raw<Box | null>(null);
	/** Without dimensions, the A4 page is stored as it is. */
	const measured = $derived(boxLength !== null && boxWidth !== null && boxLength >= 40 && boxWidth >= 40);
	const content = $derived(sheet && sheetContent(sheet, players));
	const layout = $derived(inBox && content ? planLayout(content, measured ? [boxLength!, boxWidth!] : [400, 400]) : null);

	async function choose(id: string) {
		error = '';
		const [f, b] = await Promise.all([loadSheet(id), loadBox(id)]).catch(() => [null, null]);
		/* Another game was chosen in the meantime. */
		if (id !== gameId) return;
		if (!f) {
			error = 'Cette feuille ne se charge pas. Choisissez-en une autre, ou réessayez avec le réseau.';
			return;
		}
		sheet = f;
		box = b;
		players = f.mode === 'equipes' ? 2 : f.mode === 'cooperatif' ? 5 : Math.min(8, f.joueurs.max);
		[boxLength, boxWidth] = b?.mm ? [b.mm[0]!, b.mm[1]!] : [null, null];
	}
	onMount(async () => {
		const q = page.url.searchParams;
		const store = await app.store();
		custom = (await store.list('feuille')).map((x) => ({ id: x.id, nom: x.feuille.nom }));
		const p = q.get('partie');
		if (p) {
			match = await store.get('partie', p);
			if (match) {
				sheet = match.feuille;
				return;
			}
			error = 'Cette partie est introuvable. Voici une feuille vierge à la place.';
		}
		gameId = q.get('jeu') ?? 'pixies';
		await choose(gameId);
	});

	/* The page format can only be set with @page, never with a block style. */
	$effect(() => {
		const pageStyle = new CSSStyleSheet();
		pageStyle.replaceSync(
			inBox
				? `@page { size: A4 ${layout && layout.page[0] > layout.page[1] ? 'landscape' : 'portrait'}; margin: 0; }`
				: `@page { size: ${paper} ${orientation}; margin: ${paper === 'A4' ? 12 : 8}mm; }`
		);
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageStyle];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== pageStyle);
		};
	});

	const r = $derived(match && computeScores(match));
	const names = $derived(match ? match.participants.map((p) => p.nom) : Array.from({ length: players }, () => ''));
	const lines = $derived<Round[]>(
		sheet
			? [
					...Array.from({ length: match ? match.manches : (sheet.manches ?? rounds) }, (_, i) => i),
					...(hasFinalRound(sheet) ? (['F'] as const) : [])
				]
			: []
	);
	/** A single cell per round: the score line is enough. */
	const single = $derived(sheet !== null && sheet.champs.length === 1);
	const nb = (n: number | null | undefined) => (n == null ? '' : formatNumber(n));
</script>

<svelte:head><title>{sheet ? `Imprimer ${sheet.nom}` : 'Imprimer une feuille'}, Marquassin</title></svelte:head>

<div class="stack settings">
	<h1>Imprimer {match ? 'la partie' : 'une feuille vierge'}</h1>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<div class="options">
		{#if !match}
			<div class="field">
				<label for="jeu">Jeu</label>
				<select id="jeu" bind:value={gameId} onchange={() => choose(gameId)}>
					{#each [...catalogue, ...custom] as j (j.id)}<option value={j.id}>{j.nom}</option>{/each}
				</select>
			</div>
			{#if !(inBox && sheet?.mode === 'cooperatif' && sheet.manches !== 1)}<div class="field">
				<label for="joueurs">{sheet?.mode === 'equipes' ? 'Équipes' : sheet?.mode === 'cooperatif' ? 'Parties' : 'Joueurs'}</label>
				<select id="joueurs" bind:value={players}>
					{#each { length: sheet?.mode === 'cooperatif' ? 8 : (sheet?.joueurs.max ?? 8) }, i}<option value={i + 1}>{i + 1}</option>{/each}
				</select>
			</div>{/if}
			{#if sheet?.manches === null && !inBox}
				<div class="field">
					<label for="manches">Manches</label>
					<select id="manches" bind:value={rounds}>{#each [5, 10, 15, 20] as n (n)}<option value={n}>{n}</option>{/each}</select>
				</div>
			{/if}
		{/if}
		<div class="field">
			<label for="papier">Papier</label>
			<select id="papier" bind:value={() => (match ? paper : paperChoice), (v) => (paperChoice = v)}>
				{#if !match}<option value="boite">Boîte du jeu</option>{/if}
				<option>A4</option><option>A5</option>
			</select>
		</div>
		{#if inBox}
			<div class="field">
				<label for="longueur">Longueur, en mm</label>
				<input id="longueur" type="number" inputmode="numeric" min="40" max="700" bind:value={boxLength} />
			</div>
			<div class="field">
				<label for="largeur">Largeur, en mm</label>
				<input id="largeur" type="number" inputmode="numeric" min="40" max="700" bind:value={boxWidth} />
			</div>
		{:else}<div class="field">
			<label for="sens">Orientation</label>
			<select id="sens" bind:value={() => orientation, (v) => (chosenOrientation = v)}><option value="portrait">Portrait</option><option value="landscape">Paysage</option></select>
		</div>{/if}
	</div>
	{#if inBox}
		<label class="check"><input type="checkbox" bind:checked={plain} /> Économiser l'encre, sans illustration</label>
		<div role="status">
			{#if layout}<p>{instruction(layout)}</p>
			{:else if sheet}<p>Cette boîte est trop petite pour autant de colonnes. Choisissez moins de joueurs, ou le papier A4.</p>{/if}
			{#if sheet && !measured}<p>Mesurez l'extérieur de votre boîte et indiquez sa longueur et sa largeur : la feuille prendra sa taille.</p>
			{:else if box && !box.sur}<p>Les dimensions de cette boîte sont à vérifier : mesurez la vôtre avant de couper.</p>{/if}
		</div>
	{/if}
	<div class="line">
		<button class="btn primary" type="button" disabled={!sheet || (inBox && !layout)} onclick={() => print()}>Imprimer</button>
		<p class="quiet">Pour un fichier PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d'impression.{inBox ? " Gardez l'échelle à 100 %." : ''}</p>
	</div>
	<h2>Aperçu</h2>
</div>

{#if sheet}
	{const f = $derived(sheet)}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="preview" role="region" aria-label="Aperçu de la feuille" tabindex="0" bind:clientWidth={frameWidth}>
		{#if inBox}
			{#if layout && content}
				<!-- Shrunk to the width of the screen; the paper keeps the real size. -->
				<div class="scale" style:zoom={frameWidth ? Math.min(1, (frameWidth - 24) / (layout.page[0] * 3.7796)) : 1}>
					<BoxSheet sheet={f} {content} {layout} {plain} />
				</div>
			{/if}
		{:else}<article class="sheet" data-paper={paper} data-orientation={orientation}>
			<div class="header">
				<p class="title">{f.nom}</p>
				<p>{match ? formatDate(match.termineeLe ?? match.creeLe) : 'Date :'}</p>
			</div>
			{#if match?.statut === 'terminee'}<p>{resultSentence(match)}</p>{/if}
			<table>
				<caption class="sr">Feuille de scores de {f.nom}</caption>
				<thead>
					<tr>
						<th scope="col"><span class="sr">Catégorie</span></th>
						{#each names as n, i (i)}<th scope="col">{#if n}{n}{:else}<span class="sr">Joueur {i + 1}, nom à écrire</span>{/if}</th>{/each}
					</tr>
				</thead>
				{#each lines as m (m)}
					<tbody>
						{#if !single}
							{#if f.manches !== 1}
								<tr class="round"><th scope="rowgroup" colspan={names.length + 1}>{roundName(f, m)}</th></tr>
							{/if}
							{#each fieldsOf(f, m) as c, i (c.id)}
								{#if f.manches === 1 && c.section && c.section !== fieldsOf(f, m)[i - 1]?.section}
									<tr class="round"><th scope="rowgroup" colspan={names.length + 1}>{c.section}</th></tr>
								{/if}
								<tr>
									<th scope="row">{c.libelle}</th>
									{#each names as _, k (k)}
										<td>{#if match}{formatValue(c, readEntry(match, m, match.participants[k]!.id, c.id))}{:else if c.type === 'case'}<span class="square"></span>{/if}</td>
									{/each}
								</tr>
							{/each}
							{#each (f.calculs ?? []).filter((c) => isShown(c) && (c.portee ?? 'manche') === (m === 'F' ? 'partie' : 'manche')) as c (c.id)}
								<tr class="computed">
									<th scope="row">{c.libelle}</th>
									{#each names as _, k (k)}<td>{nb(m === 'F' ? r?.participants[k]?.final?.computations[c.id] : r?.participants[k]?.rounds[m]?.computations[c.id])}</td>{/each}
								</tr>
							{/each}
						{/if}
						{#if single || f.manches !== 1}
							<tr class={{ score: !single }}>
								<th scope="row">{single ? roundName(f, m) : m === 'F' ? 'Points de fin' : 'Score de la manche'}</th>
								{#each names as _, k (k)}<td>{nb(m === 'F' ? r?.participants[k]?.final?.score : r?.participants[k]?.rounds[m]?.score)}</td>{/each}
							</tr>
						{/if}
					</tbody>
				{/each}
				<tbody>
					<tr class="total"><th scope="row">Total</th>{#each names as _, k (k)}<td>{nb(r?.participants[k]?.total)}</td>{/each}</tr>
					{#if r && f.mode !== 'cooperatif'}
						<tr><th scope="row">Rang</th>{#each r.participants as x (x.participant.id)}<td>{x.participant.retire ? 'Retiré' : x.total === null ? '' : x.rank}</td>{/each}</tr>
					{/if}
				</tbody>
			</table>
			{#if match?.note}<p>Note : {match.note}</p>{/if}
			{#if !match}
				<div class="foot">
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
	.preview {
		/* Also holds hidden texts, which are positioned absolutely. */
		position: relative;
		overflow-x: auto;
		margin-top: 0.5rem;
		padding: 0.75rem;
		background: var(--mat-inset);
		border-radius: 0.375rem;
	}
	.sheet {
		background: #fff;
		color: #000;
		width: 210mm;
		padding: 12mm;
		font-size: 11pt;
		line-height: 1.25;
	}
	.sheet[data-orientation='landscape'] {
		width: 297mm;
	}
	.sheet[data-paper='A5'] {
		width: 148mm;
		padding: 8mm;
		font-size: 9pt;
	}
	.sheet[data-paper='A5'][data-orientation='landscape'] {
		width: 210mm;
	}
	.header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 2em;
		padding-bottom: 3mm;
	}
	.header p:last-child {
		min-width: 12em;
	}
	.title {
		font-family: var(--title);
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
	[data-paper='A5'] th,
	[data-paper='A5'] td {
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
	[data-paper='A5'] th:first-child {
		width: 34mm;
	}
	tbody {
		break-inside: avoid;
	}
	.round th {
		height: 6mm;
		font-weight: 700;
		border-inline-color: transparent;
	}
	.computed th {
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
	.square {
		display: inline-block;
		width: 4mm;
		height: 4mm;
		border: 0.4mm solid #000;
		vertical-align: middle;
	}
	.foot {
		font-size: 0.85em;
	}
	.foot p {
		max-width: none;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 2.75rem;
	}
	@media print {
		.scale {
			zoom: 1 !important;
		}
		.settings {
			display: none;
		}
		.preview {
			overflow: visible;
			margin: 0;
			padding: 0;
			background: none;
		}
		.sheet,
		.sheet[data-paper][data-orientation] {
			width: 100%;
			padding: 0;
		}
	}
</style>
