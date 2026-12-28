<script lang="ts">
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import { limitNotice } from '#lib/domains/games/model/fields.ts';
	import type { CounterField, Value } from '#lib/domains/games/model/sheet.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import { nextAllowed } from '../../model/entry.ts';
	import ClearButton from './ClearButton.svelte';
	import FieldName from './FieldName.svelte';
	import { type FieldView, isLong } from './field-view.ts';
	import TypingBox from './TypingBox.svelte';

	let {
		id,
		field,
		view,
		value,
		player,
		onSet,
		onFocus,
		onType,
		onConfirm
	}: {
		id: string;
		field: CounterField;
		view: FieldView;
		value: Value | null;
		player: string;
		/** A button was touched: an action of its own. */
		onSet: (value: number | null) => void;
		onFocus: () => void;
		onType: (value: number | null) => void;
		onConfirm: () => void;
	} = $props();

	const from = $derived(`de ${player}`);
	const less = $derived(nextAllowed(field, value, -1));
	const more = $derived(nextAllowed(field, value, 1));
	const notice = $derived(limitNotice(field, value));
	const unit = $derived(field.unite ?? `un point à ${field.libelle}`);
</script>

<div class="tete">
	{#if view.icone}<Badge icon={view.icone} tint={view.teinte} />{/if}
	<div>
		<h3 class="nom"><FieldName name={field.libelle} short={view.court} /></h3>
		{#if view.aide && !isLong(view.aide)}<p class="aide" id="{id}-a">{view.aide}</p>{/if}
	</div>
</div>
{#if isLong(view.aide)}<p class="aide dessous" id="{id}-a">{view.aide}</p>{/if}
<div class="compteur" role="group" aria-label="{field.libelle} {from}">
	{#if value === null}
		<button class="btn chiffres" type="button" aria-label="0, noter zéro pour {field.libelle} {from}" onclick={() => onSet(0)}>0</button>
	{:else}
		<button class="btn" type="button" aria-label="Retirer {unit} à {player}" aria-disabled={less === null} onclick={() => less !== null && onSet(less)}><Icon name="moins" /></button>
	{/if}
	<div class="milieu">
		<TypingBox {id} name="{field.libelle}, {from}" {value} ownKeypad={false} described={[view.aide && `${id}-a`, notice && `${id}-e`]} {onFocus} {onType} {onConfirm} />
		{#if value !== null}<ClearButton label="{field.libelle} {from}" onClear={() => onSet(null)} />{/if}
	</div>
	<button class="btn" type="button" aria-label="Ajouter {unit} à {player}" aria-disabled={more === null} onclick={() => more !== null && onSet(more)}><Icon name="plus" /></button>
</div>
{#if notice}<p class="aide erreur large" id="{id}-e">{notice}</p>{/if}

<style>
	.compteur {
		display: grid;
		grid-template-columns: 3.25rem 3.25rem 3.25rem;
		column-gap: 0.25rem;
		align-items: center;
		text-align: center;
	}
	/* Height kept for « Vider »: the buttons do not move when it appears. */
	.milieu {
		display: grid;
		align-content: center;
		justify-items: center;
		min-height: 5.5rem;
	}
	.compteur > .btn {
		min-width: 44px;
		min-height: 3.25rem;
		padding: 0;
		font-size: 1.15rem;
	}
	.large {
		grid-column: 1 / -1;
		max-width: none;
	}
	@media (max-width: 21rem) {
		.compteur {
			flex: 1 0 100%;
			grid-template-columns: minmax(44px, 1fr) auto minmax(44px, 1fr);
		}
	}
</style>
