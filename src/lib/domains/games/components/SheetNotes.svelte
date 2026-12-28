<script lang="ts">
	import type { Sheet } from '../model/sheet.ts';
	import { artworkOf } from '../services/artwork.ts';

	let { sheet }: { sheet: Sheet | null } = $props();
	const artwork = $derived(sheet && artworkOf(sheet.id));
</script>

<!-- Present as soon as the sheet is read: what follows does not jump. -->
{#if !sheet || sheet.remarques?.length || sheet.source}
	<details class="papier plie">
		<summary>À savoir sur ce décompte</summary>
		<div class="pile serre">
			{#each sheet?.remarques ?? [] as r (r)}<p>{r}</p>{/each}
			{#if sheet?.source}
				<p class="discret">
					Source :
					{#if sheet.source.url}<a href={sheet.source.url} rel="noreferrer">{sheet.source.titre}</a
						>{:else}{sheet.source.titre}{/if}.
					{sheet.source.remarque ?? ''}
				</p>
				{#if artwork?.credit}
					<p class="discret"><a href={artwork.credit.url} rel="noreferrer">{artwork.credit.texte}</a>.</p>
				{:else if artwork}
					<p class="discret">Le logo et l'illustration appartiennent à l'éditeur du jeu.</p>
				{/if}
			{/if}
		</div>
	</details>
{/if}

<style>
	summary {
		min-height: 2.75rem;
		display: list-item;
		padding-block: 0.6rem;
		cursor: pointer;
		font-weight: 650;
	}
</style>
