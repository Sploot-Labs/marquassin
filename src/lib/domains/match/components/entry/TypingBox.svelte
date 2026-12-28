<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Value } from '#lib/domains/games/model/sheet.ts';
	import { parseTyped } from '../../model/entry.ts';

	let {
		id,
		name,
		value,
		active = false,
		ownKeypad,
		described,
		onFocus,
		onType,
		onConfirm
	}: {
		id: string;
		/** Only when no label names it. */
		name?: string;
		value: Value | null;
		active?: boolean;
		/** The keypad of the site is used: the one of the phone stays away. */
		ownKeypad: boolean;
		/** Ids of what explains it. */
		described: (string | false | undefined)[];
		onFocus: () => void;
		onType: (value: number | null) => void;
		onConfirm: () => void;
	} = $props();

	const text = $derived(typeof value === 'number' ? formatNumber(value).replace(/\s/g, '') : '');
	/** The cell was just touched: its content is selected, typing replaces it. */
	let justFocused = false;
</script>

<input
	{id}
	aria-label={name}
	class={['nombre chiffres', { active }]}
	type="text"
	inputmode={ownKeypad ? 'none' : 'numeric'}
	autocomplete="off"
	enterkeyhint="next"
	placeholder="vide"
	value={text}
	aria-describedby={described.filter(Boolean).join(' ') || undefined}
	onfocus={(e) => {
		onFocus();
		if (ownKeypad) return;
		justFocused = true;
		e.currentTarget.select();
	}}
	onclick={(e) => {
		/* The touch that gives focus moves the cursor: select again. */
		if (justFocused) e.currentTarget.select();
		justFocused = false;
	}}
	oninput={(e) => {
		const n = parseTyped(e.currentTarget.value);
		if (n === undefined) e.currentTarget.value = text;
		else onType(n);
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter') {
			e.preventDefault();
			onConfirm();
		}
	}}
/>

<style>
	.nombre {
		width: 5.5rem;
		min-height: 3.25rem;
		padding: 0.25rem 0.75rem;
		border: 1.5px solid var(--trait);
		border-radius: var(--r1);
		background: var(--papier);
		font-size: 1.6rem;
		font-weight: 750;
		text-align: right;
	}
	.nombre::placeholder {
		font-size: 1rem;
		font-weight: 400;
		color: var(--encre-2);
		opacity: 1;
	}
	:global(.tuile) .nombre {
		width: 100%;
		border-color: transparent;
		background: var(--tapis-creux);
		text-align: center;
		box-shadow: none;
	}
	:global(.serree) .nombre {
		padding-inline: 0;
	}
	:global(.compteur) .nombre {
		width: 3.25rem;
		min-height: 2.75rem;
		padding: 0;
		font-size: 1.5rem;
		text-align: center;
	}
	.nombre.active {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
	}
	@media (max-width: 21rem) {
		.nombre {
			width: 100%;
		}
	}
</style>
