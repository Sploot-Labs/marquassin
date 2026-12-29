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
	<legend class="name">{field.libelle}<span class="sr">, {from}</span></legend>
	<div class="side">
		{#if view.aide}<p class="hint">{view.aide}</p>{/if}
		<div class="tip">
			<output class="value sum digits">
				{#if value === null}<span class="empty">vide</span>{:else}{formatNumber(chosen.reduce((a, b) => a + b, 0))}{/if}
			</output>
			{#if value === null}
				<button class="btn small" type="button" aria-label="{field.libelle} : aucune {from}" onclick={() => onEnter([])}>Aucune</button>
			{:else}<ClearButton label="{field.libelle} {from}" {onClear} />{/if}
		</div>
	</div>
	<div class="boxes">
		{#each field.valeurs as n (n)}
			<label class="toggle">
				<input type="checkbox" checked={chosen.includes(n)} onchange={() => toggle(n)} />
				<span class="digits">{formatNumber(n)}</span>
			</label>
		{/each}
	</div>
</fieldset>

<style>
	.side {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.tip {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-left: auto;
	}
	/* The large digits to touch. */
	.boxes {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.5rem;
		padding-top: 0.5rem;
	}
	.boxes .toggle > span {
		min-height: 3.75rem;
		font-family: var(--digits);
		font-weight: 800;
		font-synthesis: none;
		font-size: 1.75rem;
	}
	.boxes .toggle input:checked + span {
		background: var(--wood);
		border-color: var(--wood);
		color: var(--on-wood);
	}
	.value {
		font-size: 1.5rem;
		font-weight: 750;
	}
	.empty {
		font-size: 1rem;
		font-weight: 400;
		color: var(--ink-2);
	}
	.sum {
		font-size: 1.75rem;
		line-height: 1.2;
	}
</style>
