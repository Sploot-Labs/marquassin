<script lang="ts">
	import { fieldsOf } from '#lib/domains/games/model/fields.ts';
	import { fieldLook } from '#lib/domains/games/model/look.ts';
	import type { Field, NumberField, Value } from '#lib/domains/games/model/sheet.ts';
	import { lookOf } from '#lib/domains/games/services/looks.svelte.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { sectionsOf, tileKind } from '../model/entry.ts';
	import type { Match, Participant } from '../model/match.ts';
	import { readEntry } from '../model/play.ts';
	import type { CellResult } from '../model/scoring.ts';
	import CellsInput from './entry/CellsInput.svelte';
	import CheckInput from './entry/CheckInput.svelte';
	import ChoiceInput from './entry/ChoiceInput.svelte';
	import CounterInput from './entry/CounterInput.svelte';
	import NumberInput from './entry/NumberInput.svelte';
	import Keypad from './Keypad.svelte';
	import RoundSummary from './RoundSummary.svelte';

	let {
		match,
		participant,
		result,
		onEnter,
		onNext
	}: {
		match: Match;
		participant: Participant;
		result: CellResult | null | undefined;
		/** Entries with the same `mergeKey` are undone in one gesture. */
		onEnter: (field: Field, value: Value | null, mergeKey?: string) => void;
		onNext: () => void;
	} = $props();

	const uid = $props.id();
	const idOf = (c: Field) => `${uid}-${c.id}`;
	const round = $derived(match.position.manche);
	const fields = $derived(fieldsOf(match.feuille, round));
	const look = $derived(lookOf(match.feuille.id));
	const columns = $derived(look.colonnes ?? 1);
	const from = $derived(`de ${participant.nom}`);
	const valueOf = (c: Field) => readEntry(match, round, participant.id, c.id);

	const numbers = $derived(fields.filter((c) => c.type === 'nombre'));
	/** The cells where digits are typed: Enter goes from one to the next. */
	const typed = $derived(fields.filter((c) => c.type === 'nombre' || c.type === 'compteur'));
	/** Cell whose keypad is open. If there is only one number, it is open by default. */
	let activeId = $state<string | null>(null);
	let mergeKey = $state('');
	const byDefault = $derived(fields.length <= 2 && numbers.length === 1);
	const openId = $derived(activeId ?? (byDefault ? numbers[0]!.id : null));
	/** The keypad that is always open goes below the other cell, otherwise it pushes it off the screen. */
	const keypadBelow = $derived(byDefault && fields.every((c) => c.type === 'nombre' || c.type === 'case'));

	/* Changing player or round starts a new input. */
	$effect(() => {
		void participant.id;
		void round;
		activeId = null;
		mergeKey = newId();
	});

	function focusField(c: Field) {
		if (c.type === 'nombre') scrollToKeypad(c);
		if (activeId === c.id && mergeKey) return;
		activeId = c.id;
		mergeKey = newId();
	}
	/** Near the bottom of the screen, the keypad would open behind the bar: the page scrolls just enough. */
	function scrollToKeypad(c: Field) {
		requestAnimationFrame(() => {
			document.getElementById(idOf(c))?.closest('.rows')?.querySelector('.keypad')?.scrollIntoView({
				block: 'nearest',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
			});
		});
	}
	function confirmField(c: Field) {
		const nextField = typed[typed.findIndex((x) => x.id === c.id) + 1];
		if (nextField) document.getElementById(idOf(nextField))?.focus();
		else {
			/* Puts away the keyboard of the phone before moving to the next player. */
			if (c.type === 'compteur') document.getElementById(idOf(c))?.blur();
			onNext();
		}
	}
	/** An action of its own, not merged with what is being typed. */
	function set(c: Field, value: number | null) {
		mergeKey = newId();
		onEnter(c, value);
	}
</script>

{#each sectionsOf(fields) as s, i (s.name + i)}
	<section class="paper" aria-labelledby={s.name ? `${uid}-s${i}` : undefined} aria-label={s.name ? undefined : `Points ${from}`}>
		{#if s.name}<h2 id="{uid}-s{i}">{s.name}</h2>{/if}
		<div class={['rows', { docked: keypadBelow }]} style:--n={columns}>
		{#each s.fields as c, rank (c.id)}
			{const value = $derived(valueOf(c))}
			{const view = $derived(fieldLook(look, c, round))}
			{const tile = $derived(tileKind(s.fields, rank, columns))}
			{const typing = $derived({ id: idOf(c), onFocus: () => focusField(c), onType: (n: number | null) => onEnter(c, n, mergeKey), onConfirm: () => confirmField(c) })}
			<div class={['row', { 'beside-name': c.type === 'compteur' || (c.type === 'nombre' && !tile), tile, alone: tile === 'alone', dense: tile && columns > 2, open: tile && openId === c.id }]} data-tint={view.teinte}>
				{#if c.type === 'cases'}
					<CellsInput field={c} {view} {value} {from} onEnter={(v) => onEnter(c, v)} onClear={() => set(c, null)} />
				{:else if c.type === 'compteur'}
					<CounterInput {...typing} field={c} {view} {value} player={participant.nom} onSet={(v) => set(c, v)} />
				{:else if c.type === 'nombre'}
					<NumberInput {...typing} field={c} {view} {value} {from} tile={!!tile} narrow={!!tile && columns > 2} active={openId === c.id} onClear={() => set(c, null)} />
				{:else if c.type === 'choix'}
					<ChoiceInput id={idOf(c)} field={c} {view} {value} {from} onEnter={(v) => onEnter(c, v)} onClear={() => set(c, null)} />
				{:else}
					<CheckInput field={c} {view} checked={value === true} player={participant.nom} large={fields.length === 1} onEnter={(v) => onEnter(c, v)} />
				{/if}
			</div>
			{#if c.type === 'nombre' && openId === c.id && !keypadBelow}{@render keypad(c)}{/if}
		{/each}
		{#if keypadBelow}
			{#each s.fields.filter((c) => c.type === 'nombre') as c (c.id)}{@render keypad(c)}{/each}
		{/if}
		</div>
	</section>
{/each}

<RoundSummary {match} {participant} {result} />

{#snippet keypad(c: NumberField)}
	{const v = $derived(valueOf(c))}
	<Keypad
		name="{c.libelle} {from}"
		value={typeof v === 'number' ? v : null}
		negative={(c.min ?? -1) < 0}
		shortcuts={c.raccourcis ?? []}
		onChange={(n) => onEnter(c, n, mergeKey)}
		onNewTyping={() => (mergeKey = newId())}
		target="{participant.id}|{round}|{c.id}"
	/>
{/snippet}

<style>
	section {
		padding: 1rem;
	}
	section h2 {
		padding-bottom: 0.75rem;
	}
	.rows {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		/* An open tile pushes its keypad below: the next one moves up beside it. */
		grid-auto-flow: dense;
		gap: 1rem 0.5rem;
	}
	.tile {
		margin-bottom: -0.5rem;
	}
	.row {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.25rem 0.75rem;
		align-items: center;
		min-width: 0;
	}
	/* The input goes below its name when a word would not fit beside it. */
	.row.beside-name {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.beside-name > :global(.head) {
		flex: 1 1 min-content;
	}
	.beside-name :global(.name) {
		overflow-wrap: break-word;
		hyphens: manual;
	}
	.beside-name > :global(.hint) {
		order: 1;
		flex: 1 0 100%;
	}
	.rows > :global(.keypad) {
		grid-column: 1 / -1;
	}
	.row > :global(fieldset),
	.row > :global(.check) {
		grid-column: 1 / -1;
	}
	.row > :global(fieldset) {
		position: relative;
	}
	/* What the fields have in common. `:where` leaves each field free to change it. */
	.row :global(:where(.head)) {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}
	.row :global(:where(.head > :nth-child(2))) {
		flex: 1;
		min-width: 0;
	}
	.row :global(:where(.name)) {
		font-family: var(--text);
		font-size: 1.0625rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 9 3 3;
	}
	.row :global(:where(.hint)) {
		display: block;
		font-size: 0.9rem;
		font-weight: 400;
		line-height: 1.3;
		color: var(--ink-2);
	}
	.row > :global(:where(.below)) {
		grid-row: 2;
		grid-column: 1 / -1;
		max-width: none;
	}
	.row :global(.hint.error) {
		color: var(--warning);
	}
	/* Outlined keys, as in a notebook. */
	section :global(.btn:not([aria-pressed='true'])),
	section :global(.toggle > span),
	section :global(.keypad .btn:not([aria-pressed='true'])) {
		background: transparent;
		border: 1.5px solid var(--stroke-soft);
	}
	section :global(.btn:active),
	section :global(.keypad .btn:active) {
		background: var(--mat-inset);
	}
	.row :global(:where(.small)) {
		min-height: 2.75rem;
		min-width: 2.75rem;
	}
	section :global(.btn.bare.small) {
		padding-inline: 0;
		border: 0;
	}

	/* Tiles: the number in large under its name. */
	.tile {
		grid-column: auto;
		grid-template-columns: minmax(0, 1fr);
		align-content: space-between;
		padding: 0.625rem;
		border: 1.5px solid var(--stroke-soft);
		border-radius: var(--r2);
	}
	.tile.alone {
		grid-column: 1 / -1;
	}
	.tile.open {
		border-color: var(--wood);
		box-shadow: inset 0 0 0 1px var(--wood);
	}
	.tile > :global(.head) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 2.75rem;
		gap: 0.375rem;
		align-items: center;
	}
	.tile :global(.name) {
		font-size: 1rem;
	}
	.tile :global(.hint) {
		font-size: 0.8125rem;
	}
	.dense {
		padding: 0.5rem 0.25rem;
		text-align: center;
	}
	.dense > :global(.head) {
		grid-template-columns: minmax(0, 1fr);
		justify-items: center;
	}

	section :global(.toggle input:checked + span) {
		background: var(--t, var(--chosen));
		border-color: var(--ink);
		color: var(--t-ink, var(--on-chosen));
	}
	/* Points, cell and keypad together on the screen of a small phone. */
	@media (max-height: 48rem) and (max-width: 63.99rem) {
		.docked {
			row-gap: 0.5rem;
			--key-size: 2.9rem;
		}
		.docked :global(.check) {
			padding-block: 0.25rem;
		}
		.docked :global(.check .hint) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	/* Phone on its side: cells on the left, keypad on the right. */
	@media (max-height: 26rem) and (min-width: 30rem) {
		section {
			padding: 0.5rem 0.75rem;
		}
		.docked {
			grid-template-columns: minmax(12rem, 2fr) minmax(0, 3fr);
			align-items: start;
			column-gap: 1rem;
		}
		.docked .row {
			grid-column: 1;
		}
		.docked > :global(.keypad) {
			grid-column: 2;
			grid-row: 1 / span 3;
		}
		.docked :global(.hint.below),
		.docked :global(.badge) {
			display: none;
		}
	}
	@media (max-width: 24rem) {
		.row {
			column-gap: 0.5rem;
		}
		.row :global(:where(.head)) {
			gap: 0.5rem;
		}
	}
	@media (max-width: 21rem) {
		section {
			padding-inline: 0.75rem;
		}
		.row:not(.tile) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
