<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { CellsField, Value } from '#lib/domains/games/model/sheet.ts';
	import ClearButton from './ClearButton.svelte';
	import type { FieldView } from './field-view.ts';

	let {
		field,
		view,
		value,
		from,
		onEnter,
		onClear
	}: { field: CellsField; view: FieldView; value: Value | null; from: string; onEnter: (value: number[]) => void; onClear: () => void } = $props();

	const chosen = $derived(Array.isArray(value) ? value : []);
	const toggle = (n: number) => onEnter(chosen.includes(n) ? chosen.filter((x) => x !== n) : [...chosen, n].sort((a, b) => a - b));
</script>

<fieldset>
	<legend class="nom">{field.libelle}<span class="sr">, {from}</span></legend>
	<div class="cote">
		{#if view.aide}<p class="aide">{view.aide}</p>{/if}
		<div class="bout">
			<output class="valeur somme chiffres">
				{#if value === null}<span class="vide">vide</span>{:else}{formatNumber(chosen.reduce((a, b) => a + b, 0))}{/if}
			</output>
			{#if value === null}
				<button class="btn petit" type="button" aria-label="{field.libelle} : aucune {from}" onclick={() => onEnter([])}>Aucune</button>
			{:else}<ClearButton label="{field.libelle} {from}" {onClear} />{/if}
		</div>
	</div>
	<div class="cases">
		{#each field.valeurs as n (n)}
			<label class="bascule">
				<input type="checkbox" checked={chosen.includes(n)} onchange={() => toggle(n)} />
				<span class="chiffres">{formatNumber(n)}</span>
			</label>
		{/each}
	</div>
</fieldset>

<style>
	.cote {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.bout {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-left: auto;
	}
	/* The large digits to touch. */
	.cases {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.5rem;
		padding-top: 0.5rem;
	}
	.cases .bascule > span {
		min-height: 3.75rem;
		font-family: var(--chiffres);
		font-weight: 800;
		font-synthesis: none;
		font-size: 1.75rem;
	}
	.cases .bascule input:checked + span {
		background: var(--bois);
		border-color: var(--bois);
		color: var(--sur-bois);
	}
	.valeur {
		font-size: 1.5rem;
		font-weight: 750;
	}
	.vide {
		font-size: 1rem;
		font-weight: 400;
		color: var(--encre-2);
	}
	.somme {
		font-size: 1.75rem;
		line-height: 1.2;
	}
</style>
