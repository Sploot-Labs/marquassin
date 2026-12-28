<script lang="ts">
	import { fieldsOf, isShown, limitNotice, roundName } from '#lib/domains/games/model/fields.ts';
	import { fieldLook, lookOf } from '#lib/domains/games/model/look.ts';
	import type { CounterField, Field, Value } from '#lib/domains/games/model/sheet.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match, Participant } from '../model/match.ts';
	import { readEntry } from '../model/play.ts';
	import type { CellResult } from '../model/scoring.ts';
	import Badge from '#lib/domains/games/components/Badge.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Keypad from './Keypad.svelte';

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
		onEnter: (input: Field, value: Value | null, mergeKey?: string) => void;
		onNext: () => void;
	} = $props();

	const uid = $props.id();
	const round = $derived(match.position.manche);
	const fields = $derived(fieldsOf(match.feuille, round));
	const sections = $derived.by(() => {
		const list: { name: string; fields: Field[] }[] = [];
		for (const c of fields) {
			const name = c.section ?? '';
			const s = list.at(-1);
			if (s?.name === name) s.fields.push(c);
			else list.push({ name, fields: [c] });
		}
		return list;
	});
	const look = $derived(lookOf(match.feuille.id));
	const columns = $derived(look.colonnes ?? 1);
	/** Numbers that follow each other become tiles; the last of an odd series takes the row. */
	function tileKind(list: Field[], i: number): false | 'simple' | 'seule' {
		const isNumber = (n: number) => list[n]?.type === 'nombre';
		if (columns < 2 || !isNumber(i) || (!isNumber(i - 1) && !isNumber(i + 1))) return false;
		let first = i;
		while (isNumber(first - 1)) first--;
		return !isNumber(i + 1) && (i - first) % columns === 0 ? 'seule' : 'simple';
	}
	/** A long help text goes below the line, over the whole width. */
	const isLong = (help?: string) => (help?.length ?? 0) > 14;
	const numbers = $derived(fields.filter((c) => c.type === 'nombre'));
	/** The cells where digits are typed: Enter goes from one to the next. */
	const typed = $derived(fields.filter((c) => c.type === 'nombre' || c.type === 'compteur'));
	/** Cell whose keypad is open. If there is only one number, it is open by default. */
	let activeId = $state<string | null>(null);
	let mergeKey = $state('');
	/** The cell was just touched: its content is selected, typing replaces it. */
	let justFocused = false;
	const byDefault = $derived(fields.length <= 2 && numbers.length === 1);
	const openId = $derived(activeId ?? (byDefault ? numbers[0]!.id : null));
	/** The keypad that is always open goes below the other cell, otherwise it pushes it off the screen. */
	const keypadBelow = $derived(byDefault && fields.every((c) => c.type === 'nombre' || c.type === 'case'));

	const computations = $derived(
		(match.feuille.calculs ?? []).filter(
			(c) => isShown(c) && (c.portee ?? 'manche') === (round === 'F' ? 'partie' : 'manche')
		)
	);
	const from = $derived(`de ${participant.nom}`);
	const valueOf = (c: Field) => readEntry(match, round, participant.id, c.id);

	function openKeypad(c: Field) {
		if (c.type === 'nombre') scrollToKeypad(c);
		if (activeId === c.id && mergeKey) return;
		activeId = c.id;
		mergeKey = newId();
	}
	/** Near the bottom of the screen, the keypad would open behind the bar: the page scrolls just enough. */
	function scrollToKeypad(c: Field) {
		requestAnimationFrame(() => {
			document.getElementById(`${uid}-${c.id}`)?.closest('.lignes')?.querySelector('.pave')?.scrollIntoView({
				block: 'nearest',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
			});
		});
	}
	/* Changing player or round starts a new input. */
	$effect(() => {
		void participant.id;
		void round;
		activeId = null;
		mergeKey = newId();
	});

	function parseNumber(text: string): number | null | undefined {
		const t = text.replace(/[\u2212\u2013]/g, '-').replace(/\s/g, '');
		if (t === '' || t === '-') return null;
		return /^-?\d{1,7}$/.test(t) ? Number(t) : undefined;
	}
	function type(c: Field, input: HTMLInputElement) {
		const n = parseNumber(input.value);
		if (n === undefined) input.value = textOf(c);
		else onEnter(c, n, mergeKey);
	}
	const textOf = (c: Field) => {
		const v = valueOf(c);
		return typeof v === 'number' ? formatNumber(v).replace(/\s/g, '') : '';
	};
	function confirmField(c: Field) {
		const i = typed.findIndex((x) => x.id === c.id);
		const nextField = typed[i + 1];
		if (nextField) document.getElementById(`${uid}-${nextField.id}`)?.focus();
		else {
			/* Puts away the keyboard of the phone before moving to the next player. */
			if (c.type === 'compteur') document.getElementById(`${uid}-${c.id}`)?.blur();
			onNext();
		}
	}

	function nextAllowed(c: CounterField, direction: 1 | -1): number | null {
		const v = valueOf(c);
		const list = c.valeurs;
		const min = list?.[0] ?? c.min ?? -Infinity;
		if (typeof v !== 'number') {
			if (direction === -1) return null;
			return list ? (list.find((x) => x > 0) ?? list[0]!) : Math.max(1, Number.isFinite(min) ? min : 1);
		}
		/* A typed value can be outside the list or the limits: go back to the closest one. */
		if (list) return (direction === 1 ? list.find((x) => x > v) : list.findLast((x) => x < v)) ?? null;
		const max = c.max ?? Infinity;
		if (direction === 1) return v >= max ? null : Math.max(v + 1, min);
		return v <= min ? null : Math.min(v - 1, max);
	}
	function setCounter(c: Field, value: number | null) {
		mergeKey = newId();
		onEnter(c, value);
	}
	const unitLabel = (c: Field) => c.unite ?? `un point à ${c.libelle}`;
	const noticeFor = (c: Field) => limitNotice(c, valueOf(c));
	function toggleCell(c: Field, n: number) {
		const v = valueOf(c);
		const l = Array.isArray(v) ? v : [];
		onEnter(c, l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b));
	}
</script>

{#each sections as s, i (s.name + i)}
	<section class="papier" aria-labelledby={s.name ? `${uid}-s${i}` : undefined} aria-label={s.name ? undefined : `Points ${from}`}>
		{#if s.name}<h2 id="{uid}-s{i}">{s.name}</h2>{/if}
		<div class={['lignes', { doffice: keypadBelow }]} style:--n={columns}>
		{#each s.fields as c, rank (c.id)}
			{const v = $derived(valueOf(c))}
			{const empty = $derived(v === null)}
			{const x = $derived(fieldLook(look, c, round))}
			{const tile = $derived(tileKind(s.fields, rank))}
			<div class={['ligne', { 'cote-nom': c.type === 'compteur' || (c.type === 'nombre' && !tile), tuile: tile, seule: tile === 'seule', serree: tile && columns > 2, ouverte: tile && openId === c.id }]} data-teinte={x.teinte}>
				{#if c.type === 'cases'}
					<fieldset>
						<legend class="nom">{c.libelle}<span class="sr">, {from}</span></legend>
						<div class="cote">
							{#if x.aide}<p class="aide">{x.aide}</p>{/if}
							<div class="bout">
								<output class="valeur somme chiffres">
									{#if empty}<span class="vide">vide</span>{:else}{formatNumber((v as number[]).reduce((a, b) => a + b, 0))}{/if}
								</output>
								{#if empty}
									<button class="btn petit" type="button" aria-label="{c.libelle} : aucune {from}" onclick={() => onEnter(c, [])}>Aucune</button>
								{:else}{@render clearButton(c)}{/if}
							</div>
						</div>
						<div class="cases">
							{#each c.valeurs as n (n)}
								<label class="bascule">
									<input
										type="checkbox"
										checked={Array.isArray(v) && v.includes(n)}
										onchange={() => toggleCell(c, n)}
									/>
									<span class="chiffres">{formatNumber(n)}</span>
								</label>
							{/each}
						</div>
					</fieldset>
				{:else if c.type === 'compteur'}
					{const less = $derived(nextAllowed(c, -1))}
					{const more = $derived(nextAllowed(c, 1))}
					{const notice = $derived(noticeFor(c))}
					<div class="tete">
						{#if x.icone}<Badge icon={x.icone} tint={x.teinte} />{/if}
						<div>
							<h3 class="nom">{@render nameOf(c, x.court)}</h3>
							{#if x.aide && !isLong(x.aide)}<p class="aide" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
						</div>
					</div>
					{#if isLong(x.aide)}<p class="aide dessous" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
					<div class="compteur" role="group" aria-label="{c.libelle} {from}">
						{#if empty}
							<button class="btn chiffres" type="button" aria-label="0, noter zéro pour {c.libelle} {from}" onclick={() => setCounter(c, 0)}>0</button>
						{:else}
							<button
								class="btn"
								type="button"
								aria-label="Retirer {unitLabel(c)} à {participant.nom}"
								aria-disabled={less === null}
								onclick={() => less !== null && setCounter(c, less)}><Icon name="moins" /></button
							>
						{/if}
						<div class="milieu">
							{@render typingBox(c, x.aide, notice, `${c.libelle}, ${from}`)}
							{#if !empty}{@render clearButton(c)}{/if}
						</div>
						<button
							class="btn"
							type="button"
							aria-label="Ajouter {unitLabel(c)} à {participant.nom}"
							aria-disabled={more === null}
							onclick={() => more !== null && setCounter(c, more)}><Icon name="plus" /></button
						>
					</div>
					{#if notice}<p class="aide erreur large" id="{uid}-{c.id}-e">{notice}</p>{/if}
				{:else if c.type === 'nombre'}
					{const notice = $derived(noticeFor(c))}
					<div class="tete">
						{#if x.icone}<Badge icon={x.icone} tint={x.teinte} />{/if}
						<div class="titre">
							<label class="nom" for="{uid}-{c.id}">{@render nameOf(c, x.court)}<span class="sr">, {from}</span></label>
							{#if x.aide && (tile || !isLong(x.aide))}<p class={['aide', { sr: tile && columns > 2 }]} id="{uid}-{c.id}-a">{x.aide}</p>{/if}
							{#if notice}<p class="aide erreur" id="{uid}-{c.id}-e">{notice}</p>{/if}
						</div>
						<div class="efface">{#if !empty && openId !== c.id}{@render clearButton(c)}{/if}</div>
					</div>
					{#if !tile && isLong(x.aide)}<p class="aide dessous" id="{uid}-{c.id}-a">{x.aide}</p>{/if}
					{@render typingBox(c, x.aide, notice)}
				{:else if c.type === 'choix'}
					<fieldset>
						<legend class="nom avec">{#if x.icone}<Badge icon={x.icone} tint={x.teinte} />{/if}{c.libelle}<span class="sr">, {from}</span></legend>
						{#if !empty}<div class="coin">{@render clearButton(c)}</div>{/if}
						{#if x.aide}<p class="aide">{x.aide}</p>{/if}
						<div class={['options', { mots: c.options.some((o) => (o.libelle?.length ?? 0) > 3) }]}>
							{#each c.options as o (o.valeur)}
								<label class="bascule">
									<input
										type="radio"
										name="{uid}-{c.id}"
										checked={v === o.valeur}
										onchange={() => onEnter(c, o.valeur)}
									/>
									<span class="chiffres">{o.libelle ?? formatNumber(o.valeur)}</span>
								</label>
							{/each}
						</div>
					</fieldset>
				{:else}
					<label class={['coche', { grande: fields.length === 1 }]}>
						{#if x.icone}<Badge icon={x.icone} tint={x.teinte} />{/if}
						<span class="texte">
							<span class="nom">{c.libelle}</span><span class="sr">, {participant.nom}</span>
							{#if x.aide}<span class="aide">{x.aide}</span>{/if}
						</span>
						<input type="checkbox" checked={v === true} onchange={(e) => onEnter(c, e.currentTarget.checked)} />
					</label>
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

{#if computations.length || match.feuille.manches !== 1}
	<div class="bilan papier">
		{#if computations.length}
			<dl>
				{#each computations as c (c.id)}
					{const v = $derived(result?.computations[c.id] ?? null)}
					<div>
						<dt>{c.libelle}</dt>
						<dd class="chiffres">{v === null ? 'à venir' : formatNumber(v)}</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if match.feuille.manches !== 1}
			<p class="points">
				<span>{participant.nom}, {roundName(match.feuille, round).toLowerCase()}</span>
				<strong class={['chiffres', { rien: result?.score == null }]} data-manche>{result?.score == null ? 'vide' : `${formatNumber(result.score)} ${Math.abs(result.score) > 1 ? 'points' : 'point'}`}</strong>
			</p>
		{/if}
	</div>
{/if}

{#snippet keypad(c: Field)}
	{const v = $derived(valueOf(c))}
	{#if c.type === 'nombre'}
		<Keypad
			name="{c.libelle} {from}"
			value={typeof v === 'number' ? v : null}
			negative={(c.min ?? -1) < 0}
			shortcuts={c.raccourcis ?? []}
			onChange={(n) => onEnter(c, n, mergeKey)}
			onNewTyping={() => (mergeKey = newId())}
			target="{participant.id}|{round}|{c.id}"
		/>
	{/if}
{/snippet}
{#snippet nameOf(c: Field, short: string)}
	{#if short !== c.libelle}<span aria-hidden="true">{short}</span><span class="sr">{c.libelle}</span>{:else}{c.libelle}{/if}
{/snippet}
{#snippet typingBox(c: Field, help: string | undefined, notice: string, name?: string)}
	<input
		id="{uid}-{c.id}"
		aria-label={name}
		class={['nombre chiffres', { active: c.type === 'nombre' && openId === c.id }]}
		type="text"
		inputmode={c.type === 'compteur' ? 'numeric' : 'none'}
		autocomplete="off"
		enterkeyhint="next"
		placeholder="vide"
		value={textOf(c)}
		aria-describedby={[help && `${uid}-${c.id}-a`, notice && `${uid}-${c.id}-e`].filter(Boolean).join(' ') || undefined}
		onfocus={(e) => {
			openKeypad(c);
			if (c.type !== 'compteur') return;
			justFocused = true;
			e.currentTarget.select();
		}}
		onclick={(e) => {
			/* The touch that gives focus moves the cursor: select again. */
			if (c.type === 'compteur' && justFocused) e.currentTarget.select();
			justFocused = false;
		}}
		oninput={(e) => type(c, e.currentTarget)}
		onkeydown={(e) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				confirmField(c);
			}
		}}
	/>
{/snippet}
{#snippet clearButton(c: Field)}
	<button class="btn nu petit" type="button" aria-label="Vider {c.libelle} {from}" onclick={() => setCounter(c, null)}>Vider</button>
{/snippet}

<style>
	section {
		padding: 1rem;
	}
	section h2 {
		padding-bottom: 0.75rem;
	}
	.lignes {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		/* An open tile pushes its keypad below: the next one moves up beside it. */
		grid-auto-flow: dense;
		gap: 1rem 0.5rem;
	}
	.tuile {
		margin-bottom: -0.5rem;
	}
	.ligne {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.25rem 0.75rem;
		align-items: center;
		min-width: 0;
	}
	/* The input goes below its name when a word would not fit beside it. */
	.ligne.cote-nom {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.cote-nom .tete {
		flex: 1 1 min-content;
	}
	.cote-nom .nom {
		overflow-wrap: break-word;
		hyphens: manual;
	}
	.cote-nom > .aide {
		order: 1;
		flex: 1 0 100%;
	}
	.lignes > :global(.pave) {
		grid-column: 1 / -1;
	}
	.ligne > fieldset,
	.ligne > .coche {
		grid-column: 1 / -1;
	}
	.tete {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-width: 0;
	}
	.tete > :nth-child(2),
	.titre {
		flex: 1;
		min-width: 0;
	}
	.nom {
		font-family: var(--texte);
		font-size: 1.0625rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
		hyphens: auto;
		hyphenate-limit-chars: 9 3 3;
	}
	.avec {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding-right: 3.25rem;
	}
	.aide {
		display: block;
		font-size: 0.9rem;
		font-weight: 400;
		line-height: 1.3;
		color: var(--encre-2);
	}
	.dessous {
		grid-row: 2;
		grid-column: 1 / -1;
		max-width: none;
	}
	.large {
		grid-column: 1 / -1;
		max-width: none;
	}
	.aide.erreur {
		color: var(--alerte);
	}
	/* Outlined keys, as in a notebook. */
	section .btn,
	section .bascule > span,
	section :global(.pave .btn:not([aria-pressed='true'])) {
		background: transparent;
		border: 1.5px solid var(--trait-doux);
	}
	section .btn:active,
	section :global(.pave .btn:active) {
		background: var(--tapis-creux);
	}
	.petit {
		min-height: 2.75rem;
		min-width: 2.75rem;
	}
	section .btn.nu.petit {
		padding-inline: 0;
		border: 0;
	}

	/* Tiles: the number in large under its name. */
	.tuile {
		grid-column: auto;
		grid-template-columns: minmax(0, 1fr);
		align-content: space-between;
		padding: 0.625rem;
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r2);
	}
	.tuile.seule {
		grid-column: 1 / -1;
	}
	.tuile.ouverte {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
	}
	.tuile .tete {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 2.75rem;
		gap: 0.375rem;
		align-items: center;
	}
	.tuile .titre {
		grid-row: 2;
		grid-column: 1 / -1;
	}
	.tuile .nom {
		font-size: 1rem;
	}
	.tuile .aide {
		font-size: 0.8125rem;
	}
	.efface {
		width: 2.75rem;
		height: 2.75rem;
	}
	.tuile .nombre {
		width: 100%;
		border-color: transparent;
		background: var(--tapis-creux);
		text-align: center;
		box-shadow: none;
	}
	.serree {
		padding: 0.5rem 0.25rem;
		text-align: center;
	}
	.serree .tete {
		grid-template-columns: minmax(0, 1fr);
		justify-items: center;
	}
	.serree .efface {
		display: none;
	}
	.serree .nombre {
		padding-inline: 0;
	}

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
	.ligne > fieldset {
		position: relative;
	}
	.coin {
		position: absolute;
		top: -0.2rem;
		right: 0;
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
	section .bascule input:checked + span {
		background: var(--t, var(--choisi));
		border-color: var(--encre);
		color: var(--t-encre, var(--sur-choisi));
	}
	.cases .bascule input:checked + span {
		background: var(--bois);
		border-color: var(--bois);
		color: var(--sur-bois);
	}
	.options .bascule > span {
		font-size: 1.15rem;
		min-width: 0;
		min-height: 3rem;
		padding-inline: 0.25rem;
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
	.compteur .nombre {
		width: 3.25rem;
		min-height: 2.75rem;
		padding: 0;
		font-size: 1.5rem;
		text-align: center;
	}
	.compteur > .btn {
		min-width: 44px;
		min-height: 3.25rem;
		padding: 0;
		font-size: 1.15rem;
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
	.nombre.active {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
	}
	/* A checkbox takes the whole width: it is touched without aiming. */
	.coche {
		padding: 0.625rem 0.75rem;
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r2);
	}
	.coche .texte {
		flex: 1;
		min-width: 0;
	}
	.coche:has(input:checked) {
		border-color: var(--bois);
		box-shadow: inset 0 0 0 1px var(--bois);
		background: var(--tapis-creux);
	}
	.grande {
		min-height: 6rem;
	}
	.grande .nom {
		font-family: var(--lettres);
		font-synthesis: none;
		font-size: 1.5rem;
		font-weight: 400;
	}
	.grande :global(.badge) {
		width: 3.5rem;
		height: 3.5rem;
		font-size: 1.4rem;
		border-radius: 1rem;
	}
	.bilan {
		padding: 1rem;
		display: grid;
		gap: 0.75rem;
	}
	dl {
		margin: 0;
		display: grid;
		gap: 0.375rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.points {
		display: grid;
		gap: 0.25rem;
		max-width: none;
	}
	.points span {
		overflow-wrap: anywhere;
	}
	dl + .points {
		padding-top: 0.75rem;
		border-top: 1px solid var(--trait-doux);
	}
	.points strong {
		font-family: var(--chiffres);
		font-synthesis: none;
		font-size: 2.25rem;
		font-weight: 800;
		line-height: 1.05;
		color: var(--bois);
	}
	.points .rien {
		font-family: var(--texte);
		font-size: 1.25rem;
		color: var(--encre-2);
	}
	/* Points, cell and keypad together on the screen of a small phone. */
	@media (max-height: 48rem) and (max-width: 63.99rem) {
		.doffice {
			row-gap: 0.5rem;
			--touche: 2.9rem;
		}
		.doffice .coche {
			padding-block: 0.25rem;
		}
		.doffice .coche .aide {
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
		.doffice {
			grid-template-columns: minmax(12rem, 2fr) minmax(0, 3fr);
			align-items: start;
			column-gap: 1rem;
		}
		.doffice .ligne {
			grid-column: 1;
		}
		.doffice > :global(.pave) {
			grid-column: 2;
			grid-row: 1 / span 3;
		}
		.doffice .aide.dessous,
		.doffice :global(.badge) {
			display: none;
		}
	}
	@media (max-width: 24rem) {
		.ligne {
			column-gap: 0.5rem;
		}
		.tete {
			gap: 0.5rem;
		}
	}
	@media (max-width: 21rem) {
		section {
			padding-inline: 0.75rem;
		}
		.ligne:not(.tuile) {
			grid-template-columns: minmax(0, 1fr);
		}
		.compteur {
			flex: 1 0 100%;
			grid-template-columns: minmax(44px, 1fr) auto minmax(44px, 1fr);
		}
		.nombre {
			width: 100%;
		}
	}
</style>
