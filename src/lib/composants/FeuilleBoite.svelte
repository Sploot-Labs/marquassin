<script lang="ts">
	import type { Contenu, Plan } from '#lib/impression.ts';
	import type { Feuille } from '#lib/moteur/types.ts';
	import { fondDe, siAbsente, visuelDe } from '#lib/visuels.ts';

	/** Une page A4 par face, avec autant d'exemplaires que possible. */
	let { feuille, contenu, plan, sobre }: { feuille: Feuille; contenu: Contenu; plan: Plan; sobre: boolean } = $props();
	const visuel = $derived(sobre ? null : visuelDe(feuille.id));
	const fond = $derived(sobre ? undefined : fondDe(feuille.id));
	let absent = $state(false);
	const logo = $derived(absent ? null : visuel?.logo);
	const poses = $derived(plan.poses[0] * plan.poses[1]);
	/** Repères de pli, en pourcentage de la feuille. */
	const plis = (n: number) => Array.from({ length: n - 1 }, (_, i) => ((i + 1) * 100) / n);
</script>

{#each plan.faces as face, f (f)}
	<div class="page" style:width="{plan.page[0]}mm" style:height="{plan.page[1] - 0.5}mm" style:grid-template-columns="repeat({plan.poses[0]}, {plan.taille[0]}mm)">
		{#each { length: poses }, k (k)}
			<!-- Les exemplaires suivants sont des copies : une seule est lue. -->
			<article
				class={['fiche', { coupe: plan.coupe }]}
				aria-hidden={k > 0}
				data-ambiance={feuille.ambiance ?? 'table'}
				data-jeu={feuille.id}
				style:width="{plan.taille[0]}mm"
				style:height="{plan.taille[1] - (plan.coupe ? 0 : 0.5)}mm"
				style:padding="{plan.marge}mm"
				style:font-size="{plan.police}pt"
			>
				<div class={['bandeau', { sobre: !fond, pale: logo && !logo.clair }]} style:height="{plan.bandeau}mm">
					{#if fond}<img class="fond" src={fond} alt="" />{/if}
					{#if logo}
						<img class="logo" src={logo.src} alt={feuille.nom} {@attach siAbsente(() => (absent = true))} />
					{:else}
						<p class="nom">{feuille.nom}</p>
					{/if}
					{#if face.fois === 1}<p class="date">{plan.faces.length > 1 ? (f ? 'Verso, ' : 'Recto, ') : ''}{plan.faces.length > 1 ? 'date' : 'Date'}</p>{/if}
				</div>
				{#each { length: face.fois }, t (t)}<table aria-hidden={t > 0}>
					<caption class="sr">Feuille de scores de {feuille.nom}</caption>
					<colgroup><col style:width="{plan.libelle}mm" />{#each contenu.colonnes as _, i (i)}<col />{/each}</colgroup>
					<thead>
						<tr style:height="{plan.noms}mm">
							<td class="quand">{#if face.fois > 1}Date{/if}</td>
							{#each contenu.colonnes as c, i (i)}
								<th scope="col">{#if c}{c}{:else}<span class="sr">Colonne {i + 1}, nom à écrire</span>{/if}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each face.lignes as x, i (i)}
							<tr class="l-{x.genre}" style:height="{face.hauteurs[i]}mm">
								{#if x.genre === 'titre'}
									<th scope="rowgroup" colspan={contenu.colonnes.length + 1}>{x.libelle}</th>
								{:else}
									<th scope="row">{x.libelle}</th>
									{#each contenu.colonnes as _, n (n)}
										<td>
											{#if x.parts}
												<span class="parts">{#each { length: x.parts }, p (p)}<i></i>{/each}</span>
											{:else if x.cocher?.[n]}<span class="carre"></span>{/if}
										</td>
									{/each}
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>{/each}
				{#if face.notes.length}<div class="notes">{#each face.notes as n (n)}<p>{n}</p>{/each}</div>{/if}
				{#each plis(plan.plis[0]) as x (x)}<span class="pli vertical" style:left="{x}%"></span>{/each}
				{#each plis(plan.plis[1]) as y (y)}<span class="pli" style:top="{y}%"></span>{/each}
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
	.fiche {
		position: relative;
		overflow: hidden;
		background: #fff;
		color: #000;
		line-height: 1.12;
		print-color-adjust: exact;
		-webkit-print-color-adjust: exact;
	}
	.coupe {
		outline: 0.15mm dashed #888;
		outline-offset: -0.07mm;
	}
	.bandeau {
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2mm;
		overflow: hidden;
		padding: 1mm 1.5mm;
		border-radius: 1.5mm;
		background: var(--ardoise);
		color: #fff;
	}
	/* L'illustration s'assombrit à gauche, sous le logo. */
	.bandeau::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(90deg, var(--ardoise) 25%, transparent 85%);
		opacity: 0.82;
	}
	.bandeau.pale::before {
		background: linear-gradient(90deg, #fff 40%, transparent 90%);
	}
	.fond {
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
	.nom {
		font-family: var(--titre);
		font-size: 1.35em;
		line-height: 1;
	}
	.sobre {
		padding-inline: 0;
		border-radius: 0;
		background: none;
		color: #000;
	}
	.sobre::before {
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
	.quand {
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
	.l-titre th {
		border-inline-color: transparent;
		font-weight: 700;
		vertical-align: bottom;
	}
	.l-calcul th {
		font-style: italic;
	}
	.l-calcul td {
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
	.carre {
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
	/* Petits repères aux bords : la feuille se plie de l'un à l'autre. */
	.pli {
		position: absolute;
		inset-inline: 0;
		height: 0.2mm;
		background: linear-gradient(90deg, #000 2.5mm, transparent 0 calc(100% - 2.5mm), #000 0);
	}
	.pli.vertical {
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
