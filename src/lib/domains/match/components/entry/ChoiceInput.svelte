<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import type { ChoiceField, Value } from '#lib/domains/games/model/sheet.ts';
	import ClearButton from './ClearButton.svelte';
	import type { FieldView } from './field-view.ts';

	let {
		id,
		field,
		view,
		value,
		from,
		onEnter,
		onClear
	}: { id: string; field: ChoiceField; view: FieldView; value: Value | null; from: string; onEnter: (value: number) => void; onClear: () => void } = $props();
</script>

<fieldset>
	<legend class="nom avec">{#if view.icone}<Badge icon={view.icone} tint={view.teinte} />{/if}{field.libelle}<span class="sr">, {from}</span></legend>
	{#if value !== null}<div class="coin"><ClearButton label="{field.libelle} {from}" {onClear} /></div>{/if}
	{#if view.aide}<p class="aide">{view.aide}</p>{/if}
	<div class={['options', { mots: field.options.some((o) => (o.libelle?.length ?? 0) > 3) }]}>
		{#each field.options as o (o.valeur)}
			<label class="bascule">
				<input type="radio" name={id} checked={value === o.valeur} onchange={() => onEnter(o.valeur)} />
				<span class="chiffres">{o.libelle ?? formatNumber(o.valeur)}</span>
			</label>
		{/each}
	</div>
</fieldset>

<style>
	.avec {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding-right: 3.25rem;
	}
	.coin {
		position: absolute;
		top: -0.2rem;
		right: 0;
	}
	.options .bascule > span {
		font-size: 1.15rem;
		min-width: 0;
		min-height: 3rem;
		padding-inline: 0.25rem;
	}
	.options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(2.75rem, 1fr));
		gap: 0.375rem;
		padding-top: 0.375rem;
	}
	.options.mots {
		grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
	}
</style>
