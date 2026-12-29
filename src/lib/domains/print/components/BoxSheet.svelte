<script lang="ts">
	import type { Sheet } from '#lib/domains/games/model/sheet.ts';
	import { artworkOf, backgroundOf, onImageMissing } from '#lib/domains/games/services/artwork.ts';
	import type { Layout, SheetContent } from '../model/layout.ts';

	/** One A4 page per side, with as many copies as possible. */
	let { sheet, content, layout, plain }: { sheet: Sheet; content: SheetContent; layout: Layout; plain: boolean } = $props();
	const artwork = $derived(plain ? null : artworkOf(sheet.id));
	const background = $derived(plain ? undefined : backgroundOf(sheet.id));
	let missing = $state(false);
	const logo = $derived(missing ? null : artwork?.logo);
	const copies = $derived(layout.copies[0] * layout.copies[1]);
	/** Fold marks, as a percentage of the sheet. */
	const foldMarks = (n: number) => Array.from({ length: n - 1 }, (_, i) => ((i + 1) * 100) / n);
</script>

{#each layout.faces as face, f (f)}
	<div class="page" style:width="{layout.page[0]}mm" style:height="{layout.page[1] - 0.5}mm" style:grid-template-columns="repeat({layout.copies[0]}, {layout.size[0]}mm)">
		{#each { length: copies }, k (k)}
			<!-- The next ones are copies: only one is read aloud. -->
			<article
				class={['box-sheet', { cut: layout.cut }]}
				aria-hidden={k > 0}
				data-mood={sheet.ambiance ?? 'table'}
				data-game={sheet.id}
				style:width="{layout.size[0]}mm"
				style:height="{layout.size[1] - (layout.cut ? 0 : 0.5)}mm"
				style:padding="{layout.margin}mm"
				style:font-size="{layout.font}pt"
			>
				<div class={['banner', { plain: !background, pale: logo && !logo.clair }]} style:height="{layout.banner}mm">
					{#if background}<img class="background" src={background} alt="" />{/if}
					{#if logo}
						<img class="logo" src={logo.src} alt={sheet.nom} {@attach onImageMissing(() => (missing = true))} />
					{:else}
						<p class="name">{sheet.nom}</p>
					{/if}
					{#if face.times === 1}<p class="date">{layout.faces.length > 1 ? (f ? 'Verso, ' : 'Recto, ') : ''}{layout.faces.length > 1 ? 'date' : 'Date'}</p>{/if}
				</div>
				{#each { length: face.times }, t (t)}<table aria-hidden={t > 0}>
					<caption class="sr">Feuille de scores de {sheet.nom}</caption>
					<colgroup><col style:width="{layout.label}mm" />{#each content.columns as _, i (i)}<col />{/each}</colgroup>
					<thead>
						<tr style:height="{layout.names}mm">
							<td class="when">{#if face.times > 1}Date{/if}</td>
							{#each content.columns as c, i (i)}
								<th scope="col">{#if c}{c}{:else}<span class="sr">Colonne {i + 1}, nom à écrire</span>{/if}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each face.lines as x, i (i)}
							<tr class="l-{x.kind}" style:height="{face.heights[i]}mm">
								{#if x.kind === 'title'}
									<th scope="rowgroup" colspan={content.columns.length + 1}>{x.label}</th>
								{:else}
									<th scope="row">{x.label}</th>
									{#each content.columns as _, n (n)}
										<td>
											{#if x.parts}
												<span class="parts">{#each { length: x.parts }, p (p)}<i></i>{/each}</span>
											{:else if x.checkboxes?.[n]}<span class="square"></span>{/if}
										</td>
									{/each}
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>{/each}
				{#if face.notes.length}<div class="notes">{#each face.notes as n (n)}<p>{n}</p>{/each}</div>{/if}
				{#each foldMarks(layout.folds[0]) as x (x)}<span class="fold vertical" style:left="{x}%"></span>{/each}
				{#each foldMarks(layout.folds[1]) as y (y)}<span class="fold" style:top="{y}%"></span>{/each}
			</article>
		{/each}
	</div>
{/each}

<style>
	.page {
		display: grid;
		place-content: center;
		overflow: hidden;
		background: #fff;
		break-after: page;
	}
	.page:last-child {
		break-after: auto;
	}
	.page + .page {
		margin-top: 6mm;
	}
	.box-sheet {
		position: relative;
		overflow: hidden;
		background: #fff;
		color: #000;
		line-height: 1.12;
		print-color-adjust: exact;
		-webkit-print-color-adjust: exact;
	}
	.cut {
		outline: 0.15mm dashed #888;
		outline-offset: -0.07mm;
	}
	.banner {
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2mm;
		overflow: hidden;
		padding: 1mm 1.5mm;
		border-radius: 1.5mm;
		background: var(--slate);
		color: #fff;
	}
	/* The artwork darkens on the left, under the logo. */
	.banner::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(90deg, var(--slate) 25%, transparent 85%);
		opacity: 0.82;
	}
	.banner.pale::before {
		background: linear-gradient(90deg, #fff 40%, transparent 90%);
	}
	.background {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 50% 35%;
	}
	.logo {
		height: 100%;
		width: auto;
		min-width: 0;
		max-width: 62%;
		object-fit: contain;
		object-position: 0 50%;
	}
	.name {
		font-family: var(--title);
		font-size: 1.35em;
		line-height: 1;
	}
	.plain {
		padding-inline: 0;
		border-radius: 0;
		background: none;
		color: #000;
	}
	.plain::before {
		display: none;
	}
	.date {
		flex: none;
		width: 24mm;
		max-width: 34%;
		padding: 0.8mm 1.2mm;
		border: 0.2mm solid #777;
		border-radius: 1mm;
		background: #fff;
		color: #444;
		font-size: 0.8em;
	}
	table {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		margin-top: 1mm;
	}
	th,
	td {
		padding: 0 1mm;
		border: 0.2mm solid #777;
		text-align: center;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	table + table {
		margin-top: 5mm;
	}
	.when {
		color: #444;
		font-size: 0.8em;
		text-align: left;
	}
	thead td {
		border-top: 0;
		border-left: 0;
	}
	thead th {
		border-bottom: 0.5mm solid #000;
	}
	tbody th {
		text-align: left;
		font-weight: 500;
	}
	.l-title th {
		border-inline-color: transparent;
		font-weight: 700;
		vertical-align: bottom;
	}
	.l-computed th {
		font-style: italic;
	}
	.l-computed td {
		background: #f1f1f1;
	}
	.l-total th,
	.l-total td {
		border: 0.5mm solid #000;
		font-size: 1.15em;
		font-weight: 800;
	}
	td:has(.parts) {
		padding: 0;
		vertical-align: top;
	}
	.parts {
		display: flex;
		height: 4mm;
		border-bottom: 0.15mm solid #999;
	}
	.parts i {
		flex: 1;
	}
	.parts i + i {
		border-left: 0.15mm solid #999;
	}
	.square {
		display: inline-block;
		width: 3.4mm;
		height: 3.4mm;
		border: 0.3mm solid #000;
		border-radius: 0.5mm;
		vertical-align: middle;
	}
	.notes {
		padding-top: 1.2mm;
		font-size: 0.9em;
		line-height: 1.15;
	}
	.notes p {
		max-width: none;
		margin-bottom: 0.5mm;
	}
	/* Small marks at the edges: the sheet is folded from one to the other. */
	.fold {
		position: absolute;
		inset-inline: 0;
		height: 0.2mm;
		background: linear-gradient(90deg, #000 2.5mm, transparent 0 calc(100% - 2.5mm), #000 0);
	}
	.fold.vertical {
		inset: 0 auto;
		width: 0.2mm;
		height: auto;
		background: linear-gradient(#000 2.5mm, transparent 0 calc(100% - 2.5mm), #000 0);
	}
	@media print {
		.page + .page {
			margin-top: 0;
		}
	}
</style>
