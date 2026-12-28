<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { fieldsOf, isShown, limitNotice, roundName } from '#lib/domains/games/model/fields.ts';
	import type { Field, Value } from '#lib/domains/games/model/sheet.ts';
	import { callApi, errorText } from '#lib/shared/api.ts';
	import { formatNumber } from '#lib/shared/model/text.ts';
	import type { Match, Participant } from '../model/match.ts';
	import { lineError, needsCheck, type PhotoReading, type ReadItem, type ReadLine, readValue } from '../model/photo-reading.ts';
	import { enterPhoto, readEntry } from '../model/play.ts';
	import { computeScores } from '../model/scoring.ts';
	import { loadPhotoSheet, prepareImage } from '../services/photo.ts';
	import Dialog from '#lib/shared/components/Dialog.svelte';

	let {
		match,
		participant,
		round,
		open = $bindable(false),
		onSave
	}: {
		match: Match;
		participant: Participant;
		round: number;
		open?: boolean;
		onSave: (values: Record<string, Value | null>) => void;
	} = $props();

	let step = $state<'choix' | 'attente' | 'proposition'>('choix');
	let problem = $state('');
	let image = $state('');
	let reading = $state<PhotoReading | null>(null);
	/** When the answer arrives, the lines that need a look are open. */
	let unfolded = $state<Record<string, boolean>>({});
	/** Number of the last request: an older answer is ignored. */
	let requestCount = 0;
	let title = $state<HTMLElement>();
	let camera: HTMLInputElement;
	let gallery: HTMLInputElement;

	const fields = $derived(fieldsOf(match.feuille, round));
	const already = $derived(fields.some((c) => readEntry(match, round, participant.id, c.id) !== null));
	const values = $derived(
		reading ? Object.fromEntries(fields.map((c) => [c.id, readValue(c, reading!.champs[c.id]!)])) : {}
	);
	const blocked = $derived(reading !== null && fields.some((c) => lineError(c, reading!.champs[c.id]!)));
	const result = $derived(
		computeScores(enterPhoto(match, round, participant.id, values)).participants.find((x) => x.participant.id === participant.id)
			?.rounds[round]
	);
	const score = $derived(
		!result || result.score === null || result.missing.length
			? 'incomplet'
			: `${formatNumber(result.score)} ${Math.abs(result.score) > 1 ? 'points' : 'point'}`
	);
	const computations = $derived((match.feuille.calculs ?? []).filter((c) => isShown(c) && c.portee !== 'partie'));

	function restart() {
		requestCount++;
		step = 'choix';
		problem = '';
		image = '';
		reading = null;
	}
	$effect(() => {
		if (!open) untrack(restart);
	});

	async function sendPhoto(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		/* Once emptied, the input accepts the same photo again. */
		e.currentTarget.value = '';
		if (!file || step === 'attente') return;
		restart();
		const sequence = requestCount;
		step = 'attente';
		try {
			const jpeg = await prepareImage(file);
			if (sequence !== requestCount) return;
			const l = await callApi<PhotoReading>('POST', '/photo', { jeu: match.feuille.id, version: match.feuille.version, image: jpeg });
			if (sequence !== requestCount) return;
			if (l.lisible) {
				problem = l.probleme;
				unfolded = Object.fromEntries(fields.map((c) => [c.id, needsCheck(l.champs[c.id]!) || lineError(c, l.champs[c.id]!) !== null]));
				image = jpeg;
				reading = l;
				step = 'proposition';
			} else {
				step = 'choix';
				problem = l.probleme || "La photo n'a pas pu être lue. Reprenez-la.";
			}
		} catch (e) {
			if (sequence !== requestCount) return;
			step = 'choix';
			problem = errorText(e);
		}
		await tick();
		title?.focus();
	}

	function changeItem(l: ReadLine, x: ReadItem, control: HTMLInputElement | HTMLSelectElement) {
		if (/^\d{1,4}$/.test(control.value.trim())) {
			x.valeur = Number(control.value);
			x.sur = true;
			l.lu = true;
		}
		control.value = String(x.valeur);
	}
	function addItem(c: Field, l: ReadLine) {
		const taken = l.elements.map((x) => x.valeur);
		const value = c.type === 'cases' ? (c.valeurs.find((n) => !taken.includes(n)) ?? c.valeurs[0]!) : 1;
		l.elements.push({ libelle: 'ajout à la main', valeur: value, sur: true });
		l.lu = true;
	}
	/** The touched button disappears: focus moves to « Ajouter », in the same line. */
	async function removeItem(l: ReadLine, i: number, button: HTMLElement) {
		const nextButton = button.closest('details')?.querySelector<HTMLElement>('[data-ajouter]');
		l.elements.splice(i, 1);
		await tick();
		nextButton?.focus();
	}
	function confirmLine(l: ReadLine, button: HTMLElement) {
		button.closest('details')?.querySelector<HTMLElement>('[data-ajouter]')?.focus();
		l.lu = true;
	}
	async function retry() {
		restart();
		await tick();
		title?.focus();
	}
	const display = (v: Value | null) =>
		v === null ? 'vide' : Array.isArray(v) ? (v.length ? `${v.join(' + ')} = ${formatNumber(v.reduce((a, b) => a + b, 0))}` : '0') : formatNumber(Number(v));
</script>

<Dialog title="Compter avec une photo" bind:open>
	<h3 bind:this={title} tabindex="-1">{participant.nom}{match.feuille.manches === 1 ? '' : `, ${roundName(match.feuille, round).toLowerCase()}`}</h3>
	<div role="status" class="pile serre">
		{#if step === 'attente'}<p>Lecture de la photo… Cela peut prendre une minute.</p>
		{:else}
			{#if step === 'proposition'}<p>Vérifiez le détail avant d'enregistrer. Une ligne se corrige en la dépliant.</p>{/if}
			{#if problem}<p class="erreur">{problem}</p>{/if}
		{/if}
	</div>

	{#if step === 'attente'}
		<div><button class="btn" type="button" onclick={() => (open = false)}>Annuler</button></div>
	{:else if step === 'proposition' && reading}
		<img src="data:image/jpeg;base64,{image}" alt="Aire de jeu de {participant.nom}" />
		<div class="lignes">
			{#each fields as c (c.id)}
				{const l = $derived(reading.champs[c.id]!)}
				{const error = $derived(lineError(c, l))}
				{const notice = $derived(limitNotice(c, values[c.id] ?? null))}
				<details bind:open={unfolded[c.id]}>
					<summary>
						<span class="nom">{c.libelle}{#if needsCheck(l)}<span class="avis">à vérifier</span>{/if}</span>
						<span class="valeur chiffres">{display(values[c.id] ?? null)}</span>
					</summary>
					<div class="pile serre">
						{#if l.doute}<p>{l.doute}</p>{/if}
						{#if !l.lu}<p>Cette ligne n'a pas pu être comptée. Elle restera vide si vous ne la remplissez pas.</p>{/if}
						{#if l.elements.length}
							<ul>
								{#each l.elements as x, i (x)}
									<li>
										<span class="libelle"><span>{x.libelle}</span>{#if !x.sur}<span class="avis">à vérifier</span>{/if}</span>
										{#if c.type === 'cases'}
											<select aria-label="Valeur de {x.libelle}" value={String(x.valeur)} onchange={(e) => changeItem(l, x, e.currentTarget)}>
												{#if !c.valeurs.includes(x.valeur)}<option value={String(x.valeur)}>{x.valeur}</option>{/if}
												{#each c.valeurs as n (n)}<option value={String(n)}>{n}</option>{/each}
											</select>
										{:else}
											<input aria-label="Valeur de {x.libelle}" type="text" inputmode="numeric" autocomplete="off" value={x.valeur} onchange={(e) => changeItem(l, x, e.currentTarget)} />
										{/if}
										<button class="btn nu" type="button" aria-label="Retirer {x.libelle}" onclick={(e) => removeItem(l, i, e.currentTarget)}>Retirer</button>
									</li>
								{/each}
							</ul>
						{:else if l.lu}<p>Rien n'a été compté.</p>{/if}
						<div class="rang">
							<button class="btn" type="button" data-ajouter onclick={() => addItem(c, l)}>Ajouter</button>
							{#if !l.lu}<button class="btn" type="button" onclick={(e) => confirmLine(l, e.currentTarget)}>{l.elements.length ? 'Compter ces éléments' : "Il n'y en a pas"}</button>{/if}
						</div>
					</div>
				</details>
				{#if error}<p class="erreur">{error}</p>{:else if notice}<p class="erreur">{notice}</p>{/if}
			{/each}
		</div>
		<dl>
			{#each computations as c (c.id)}
				{const v = $derived(result?.computations[c.id] ?? null)}
				<div><dt>{c.libelle}</dt><dd class="chiffres">{v === null ? 'à venir' : formatNumber(v)}</dd></div>
			{/each}
			<div class="total"><dt>Total</dt><dd class="chiffres" data-score>{score}</dd></div>
		</dl>
		{#if already}<p>{participant.nom} a déjà des points pour cette manche. Ils seront remplacés.</p>{/if}
		<div class="rang">
			<button class="btn principal" type="button" disabled={blocked} onclick={() => { onSave(values); open = false; }}>{already ? 'Remplacer la saisie' : 'Enregistrer'}</button>
			<button class="btn" type="button" onclick={retry}>Reprendre une photo</button>
		</div>
	{:else}
		{#await loadPhotoSheet(match.feuille.id) then photoSheet}<p>{photoSheet?.consigne}</p>{/await}
		<p>La photo est envoyée à Anthropic pour être lue. Marquassin ne la garde pas. Ne cadrez que la table.</p>
		<div class="rang">
			<button class="btn principal" type="button" onclick={() => camera.click()}>Prendre une photo</button>
			<button class="btn" type="button" onclick={() => gallery.click()}>Choisir une photo</button>
		</div>
	{/if}
	<input bind:this={camera} type="file" accept="image/*" capture="environment" hidden onchange={sendPhoto} />
	<input bind:this={gallery} type="file" accept="image/*" hidden onchange={sendPhoto} />
</Dialog>

<style>
	img {
		width: 100%;
		max-height: 40dvh;
		object-fit: contain;
		border-radius: var(--r1);
		background: var(--tapis-creux);
	}
	.lignes {
		display: grid;
		gap: 0.5rem;
	}
	details {
		border: 1.5px solid var(--trait-doux);
		border-radius: var(--r1);
		padding-inline: 0.75rem;
	}
	details[open] {
		padding-bottom: 0.75rem;
	}
	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-height: var(--geste);
		cursor: pointer;
	}
	.nom {
		font-weight: 700;
	}
	.valeur {
		font-weight: 750;
		text-align: right;
	}
	.avis {
		display: inline-block;
		margin-left: 0.5rem;
		padding: 0 0.5rem;
		border: 1.5px solid currentColor;
		border-radius: var(--r1);
		color: var(--alerte);
		font-size: 0.875rem;
		font-weight: 650;
	}
	ul {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 4.5rem auto;
		align-items: center;
		gap: 0.5rem;
	}
	.libelle {
		overflow-wrap: anywhere;
	}
	li input,
	li select {
		width: 100%;
		min-height: var(--geste);
		padding: 0.25rem 0.5rem;
		border: 1.5px solid var(--trait);
		border-radius: var(--r1);
		background: var(--papier);
		color: var(--encre);
		font: inherit;
		text-align: center;
	}
	dl {
		display: grid;
		gap: 0.375rem;
		margin: 0;
	}
	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.total {
		padding-top: 0.5rem;
		border-top: 1px solid var(--trait-doux);
	}
	.total dd {
		font-family: var(--chiffres);
		font-synthesis: none;
		font-size: 2rem;
		font-weight: 800;
		color: var(--bois);
	}
</style>
