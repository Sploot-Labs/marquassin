<script lang="ts">
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import type { CheckField } from '#lib/domains/games/model/sheet.ts';
	import type { FieldView } from './field-view.ts';

	let {
		field,
		view,
		checked,
		player,
		large,
		onEnter
	}: {
		field: CheckField;
		view: FieldView;
		checked: boolean;
		player: string;
		/** Alone on the screen. */
		large: boolean;
		onEnter: (value: boolean) => void;
	} = $props();
</script>

<label class={['check', { big: large }]}>
	{#if view.icone}<Badge icon={view.icone} tint={view.teinte} />{/if}
	<span class="text">
		<span class="name">{field.libelle}</span><span class="sr">, {player}</span>
		{#if view.aide}<span class="hint">{view.aide}</span>{/if}
	</span>
	<input type="checkbox" {checked} onchange={(e) => onEnter(e.currentTarget.checked)} />
</label>

<style>
	/* A checkbox takes the whole width: it is touched without aiming. */
	.check {
		padding: 0.625rem 0.75rem;
		border: 1.5px solid var(--stroke-soft);
		border-radius: var(--r2);
	}
	.check .text {
		flex: 1;
		min-width: 0;
	}
	.check:has(input:checked) {
		border-color: var(--wood);
		box-shadow: inset 0 0 0 1px var(--wood);
		background: var(--mat-inset);
	}
	.big {
		min-height: 6rem;
	}
	.big .name {
		font-family: var(--letters);
		font-synthesis: none;
		font-size: 1.5rem;
		font-weight: 400;
	}
	.big :global(.badge) {
		width: 3.5rem;
		height: 3.5rem;
		font-size: 1.4rem;
		border-radius: 1rem;
	}
</style>
