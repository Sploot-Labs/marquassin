<script lang="ts">
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import { limitNotice } from '#lib/domains/games/model/fields.ts';
	import type { NumberField, Value } from '#lib/domains/games/model/sheet.ts';
	import ClearButton from './ClearButton.svelte';
	import FieldName from './FieldName.svelte';
	import { type FieldView, isLong } from './field-view.ts';
	import TypingBox from './TypingBox.svelte';

	let {
		id,
		field,
		view,
		value,
		from,
		tile,
		narrow,
		active,
		onClear,
		onFocus,
		onType,
		onConfirm
	}: {
		id: string;
		field: NumberField;
		view: FieldView;
		value: Value | null;
		from: string;
		/** The number is in large under its name. */
		tile: boolean;
		/** A tile too narrow for its help text, which is only read aloud. */
		narrow: boolean;
		/** Its keypad is open. */
		active: boolean;
		onClear: () => void;
		onFocus: () => void;
		onType: (value: number | null) => void;
		onConfirm: () => void;
	} = $props();

	const notice = $derived(limitNotice(field, value));
	const below = $derived(!tile && isLong(view.aide));
</script>

<div class="tete">
	{#if view.icone}<Badge icon={view.icone} tint={view.teinte} />{/if}
	<div class="titre">
		<label class="nom" for={id}><FieldName name={field.libelle} short={view.court} /><span class="sr">, {from}</span></label>
		{#if view.aide && !below}<p class={['aide', { sr: narrow }]} id="{id}-a">{view.aide}</p>{/if}
		{#if notice}<p class="aide erreur" id="{id}-e">{notice}</p>{/if}
	</div>
	<div class="efface">{#if value !== null && !active}<ClearButton label="{field.libelle} {from}" {onClear} />{/if}</div>
</div>
{#if below}<p class="aide dessous" id="{id}-a">{view.aide}</p>{/if}
<TypingBox {id} {value} {active} ownKeypad described={[view.aide && `${id}-a`, notice && `${id}-e`]} {onFocus} {onType} {onConfirm} />

<style>
	.titre {
		flex: 1;
		min-width: 0;
	}
	:global(.tuile) .titre {
		grid-row: 2;
		grid-column: 1 / -1;
	}
	.efface {
		width: 2.75rem;
		height: 2.75rem;
	}
	:global(.serree) .efface {
		display: none;
	}
</style>
