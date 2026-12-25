<script lang="ts">
	import { PARTIES_MIN, type LigneJoueur } from '#lib/moteur/stats.ts';
	import Jeton from './Jeton.svelte';
	let {
		lignes,
		legende,
		apparences
	}: { lignes: LigneJoueur[]; legende: string; apparences?: Map<string, { couleur: string; symbole: string }> } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="defile papier" role="region" aria-label={legende} tabindex="0">
	<table>
		<caption>{legende}</caption>
		<thead><tr><th scope="col">Joueur</th><th scope="col">Place</th><th scope="col">Victoires</th><th scope="col">Parties</th></tr></thead>
		<tbody>
			{#each lignes as l (l.id)}
				{const a = $derived(apparences?.get(l.id))}
				<tr>
					<th scope="row"><span class="qui">{#if a}<Jeton {...a} />{/if}<span>{l.nom}</span></span></th>
					<td class="chiffres fort">{#if l.place === null}<span class="sr">sans objet</span>{:else}{l.place}{#if l.classees < PARTIES_MIN}<small>provisoire</small>{/if}{/if}</td>
					<td class="chiffres">{l.victoires}</td>
					<td class="chiffres">{l.parties}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="discret">
	La place va de 0, toujours dernier, à 100, toujours premier. Elle compare des parties de jeux et de tailles différents. Elle reste provisoire avant {PARTIES_MIN} parties.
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
