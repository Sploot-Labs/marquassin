<script lang="ts">
	import { MIN_MATCHES, type PlayerStats } from '../model/stats.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	let {
		lines,
		caption,
		appearances
	}: { lines: PlayerStats[]; caption: string; appearances?: Map<string, { couleur: string; symbole: string }> } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="defile papier" role="region" aria-label={caption} tabindex="0">
	<table>
		<caption>{caption}</caption>
		<thead><tr><th scope="col">Joueur</th><th scope="col">Place</th><th scope="col">Victoires</th><th scope="col">Parties</th></tr></thead>
		<tbody>
			{#each lines as l (l.id)}
				{const a = $derived(appearances?.get(l.id))}
				<tr>
					<th scope="row"><span class="qui">{#if a}<Token {...a} />{/if}<span>{l.nom}</span></span></th>
					<td class="chiffres fort">{#if l.place === null}<span class="sr">sans objet</span>{:else}{l.place}{#if l.classees < MIN_MATCHES}<small>provisoire</small>{/if}{/if}</td>
					<td class="chiffres">{l.victoires}</td>
					<td class="chiffres">{l.parties}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="discret">
	La place va de 0, toujours dernier, à 100, toujours premier. Elle compare des parties de jeux et de tailles différents. Elle reste provisoire avant {MIN_MATCHES} parties.
</p>

<style>
	.defile {
		position: relative;
		overflow-x: auto;
		padding: 0.25rem 0.75rem;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	caption {
		text-align: left;
		font-weight: 700;
		padding-block: 0.5rem;
	}
	th,
	td {
		text-align: right;
		padding: 0.5rem 0.4rem;
		border-top: 1px solid var(--trait-doux);
	}
	th:first-child {
		text-align: left;
		overflow-wrap: anywhere;
		hyphens: auto;
	}
	thead th {
		border-top: 0;
		font-size: 0.9rem;
	}
	.qui {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.fort {
		font-size: 1.25rem;
		font-weight: 800;
	}
	thead th:first-child {
		width: 45%;
	}
	small {
		display: block;
		line-height: 1.2;
		font-size: 0.8125rem;
		font-weight: 400;
	}
</style>
