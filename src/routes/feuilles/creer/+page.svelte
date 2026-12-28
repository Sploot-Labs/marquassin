<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { checkModel, type EditorError, emptyCategory, emptyModel, toSheet } from '#lib/domains/games/model/sheet-editor.ts';
	import type { CustomSheet, EditorModel, Round } from '#lib/domains/games/model/sheet.ts';
	import { applyTheme } from '#lib/domains/games/services/theme.ts';
	import type { Match } from '#lib/domains/match/model/match.ts';
	import { createMatch, enterValue } from '#lib/domains/match/model/play.ts';
	import { computeScores } from '#lib/domains/match/model/scoring.ts';
	import type { Share } from '#lib/shared/model/document.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { shareName } from '#lib/shared/state/share-name.ts';
	import themes from '#lib/ambiances.json';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Entry from '#lib/domains/match/components/Entry.svelte';

	let m = $state<EditorModel>(emptyModel());
	let original = $state.raw<CustomSheet | null>(null);
	let where = $state('appareil');
	let errors = $state.raw<EditorError[]>([]);
	let confirming = $state(false);
	let notFound = $state(false);

	onMount(async () => {
		const id = new URL(location.href).searchParams.get('id');
		const store = await app.store();
		where = app.account ? 'compte' : 'appareil';
		if (!id) return;
		original = await store.get('feuille', id);
		if (!original?.feuille.createur) {
			notFound = true;
			return;
		}
		m = structuredClone(original.feuille.createur);
		where = original.partage.type === 'groupe' ? original.partage.id : original.partage.type;
	});
	/* The choice shows at once, on the whole page. */
	$effect(() => applyTheme(m.ambiance ?? 'table'));
	const errorOf = (field: string) => errors.find((e) => e.field === field)?.message;

	/* Live trial: the same entry and the same computation as in a match. */
	const preview = $derived.by(() => {
		const s = $state.snapshot(m);
		if (checkModel({ ...s, nom: s.nom || 'x' }).length) return null;
		return toSheet({ ...s, nom: s.nom || 'Essai' }, 'essai', 1);
	});
	let trial = $state.raw<Match | null>(null);
	$effect(() => {
		trial = preview
			? createMatch(preview, [{ id: 'a', nom: 'Exemple', couleur: 'vert', symbole: 'etoile', joueurs: [] }], { type: 'appareil' })
			: null;
	});
	const trialRounds = $derived<Round[]>(trial?.feuille.final ? [0, 'F'] : [0]);
	const trialResult = $derived(trial && computeScores(trial).participants[0]);

	async function addCategory() {
		m.categories.push(emptyCategory(m.categories));
		await tick();
		document.getElementById(`${m.categories.at(-1)!.id}-nom`)?.focus();
	}
	function moveCategory(i: number, d: number) {
		const [c] = m.categories.splice(i, 1);
		m.categories.splice(i + d, 0, c!);
	}
	function removeCategory(i: number) {
		const [c] = m.categories.splice(i, 1);
		if (m.departage?.categorie === c!.id) m.departage = null;
		messages.say(`Catégorie ${c!.nom || 'sans nom'} retirée.`, {
			label: 'Annuler',
			run: () => m.categories.splice(i, 0, c!)
		});
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		const model = $state.snapshot(m);
		errors = checkModel(model);
		if (errors.length) {
			await tick();
			document.getElementById(errors[0]!.field)?.focus();
			return;
		}
		const id = original?.id ?? newId();
		const sheet = toSheet(model, id, (original?.feuille.version ?? 0) + 1);
		const { parseSheet } = await import('#lib/domains/games/model/sheet-schema.ts');
		const l = parseSheet(sheet);
		if (!l.ok) {
			errors = [{ field: 'nom', message: l.message }];
			return;
		}
		const t = Date.now();
		const share: Share = where === 'appareil' ? { type: 'appareil' } : where === 'compte' ? { type: 'compte', id: app.account?.id ?? '' } : { type: 'groupe', id: where };
		await (await app.store()).save('feuille', { id, feuille: sheet, partage: share, creeLe: original?.creeLe ?? t, modifieLe: Math.max(t, (original?.modifieLe ?? 0) + 1) });
		messages.say(original ? 'Feuille modifiée. Les parties commencées gardent leur ancienne version.' : 'Feuille enregistrée.');
		await goto(resolve('/feuilles'));
	}
	async function deleteSheet() {
		if (!original) return;
		await (await app.store()).delete('feuille', original.id);
		messages.say('Feuille supprimée. Les parties jouées avec elle sont intactes.');
		await goto(resolve('/feuilles'));
	}
</script>

<svelte:head><title>{original ? 'Modifier une feuille' : 'Créer une feuille'}, Marquassin</title></svelte:head>

{#snippet fieldError(field: string)}
	{#if errorOf(field)}<p class="erreur" id="e-{field}">{errorOf(field)}</p>{/if}
{/snippet}

{#if notFound}
	<div class="pile">
		<h1>Feuille introuvable</h1>
		<p>Elle a été supprimée, ou elle n'a pas été faite avec le créateur.</p>
		<div><a class="btn principal" href={resolve('/feuilles')}>Voir mes feuilles</a></div>
	</div>
{:else}
<form class="pile page" onsubmit={save} novalidate>
	<h1>{original ? 'Modifier la feuille' : 'Créer une feuille'}</h1>
	{#if errors.length}<p class="erreur" role="alert">{errors.length} réglage{errors.length > 1 ? 's' : ''} à corriger. Le premier est sélectionné.</p>{/if}

	<div class="colonnes">
		<div class="pile">
			<div class="champ">
				<label for="nom">Nom du jeu</label>
				<input id="nom" bind:value={m.nom} maxlength="60" autocomplete="off" aria-invalid={errorOf('nom') ? 'true' : undefined} aria-describedby={errorOf('nom') ? 'e-nom' : undefined} />
				{@render fieldError('nom')}
			</div>
			<fieldset>
				<legend>Ambiance</legend>
				<div class="rang">
					{#each Object.entries(themes) as [v, a] (v)}
						<label class="bascule"><input type="radio" name="ambiance" checked={(m.ambiance ?? 'table') === v} onchange={() => (m.ambiance = v)} /><span><i class="pastille" data-ambiance={v}></i>{a.nom}</span></label>
					{/each}
				</div>
			</fieldset>
			<div class="deux">
				<div class="champ">
					<label for="min">Joueurs, au moins</label>
					<input id="min" type="number" inputmode="numeric" min="1" max="20" bind:value={m.min} aria-describedby={errorOf('min') ? 'e-min' : undefined} />
					{@render fieldError('min')}
				</div>
				<div class="champ">
					<label for="max">Au plus</label>
					<input id="max" type="number" inputmode="numeric" min="1" max="20" bind:value={m.max} aria-describedby={errorOf('max') ? 'e-max' : undefined} />
					{@render fieldError('max')}
				</div>
			</div>
			<fieldset>
				<legend>Qui marque des points ?</legend>
				<div class="rang">
					{#each [['individuel', 'Chaque joueur'], ['equipes', 'Des équipes'], ['cooperatif', 'Tous ensemble']] as const as [v, l] (v)}
						<label class="bascule"><input type="radio" name="mode" value={v} bind:group={m.mode} /><span>{l}</span></label>
					{/each}
				</div>
			</fieldset>
			<fieldset>
				<legend>Qui gagne ?</legend>
				<div class="rang">
					<label class="bascule"><input type="radio" name="gagnant" value="plus-haut" bind:group={m.gagnant} /><span>Le plus haut score</span></label>
					<label class="bascule"><input type="radio" name="gagnant" value="plus-bas" bind:group={m.gagnant} /><span>Le plus bas score</span></label>
				</div>
			</fieldset>
			<div class="deux">
				<div class="champ">
					<label class="coche"><input type="checkbox" checked={m.manches !== null} onchange={(e) => (m.manches = e.currentTarget.checked ? 3 : null)} />Nombre de manches fixe</label>
					{#if m.manches !== null}
						<input id="manches" type="number" inputmode="numeric" min="1" max="100" aria-label="Nombre de manches" bind:value={() => m.manches, (v) => (m.manches = v ?? 0)} aria-describedby={errorOf('manches') ? 'e-manches' : undefined} />
					{/if}
					{@render fieldError('manches')}
				</div>
				{#if m.manches !== 1}
					<div class="champ">
						<label class="coche"><input type="checkbox" checked={m.seuil !== null} onchange={(e) => (m.seuil = e.currentTarget.checked ? 100 : null)} />Fin à un certain total</label>
						{#if m.seuil !== null}
							<input id="seuil" type="number" inputmode="numeric" aria-label="Total qui arrête la partie" bind:value={() => m.seuil, (v) => (m.seuil = v ?? NaN)} aria-describedby={errorOf('seuil') ? 'e-seuil' : undefined} />
						{/if}
						{@render fieldError('seuil')}
					</div>
				{/if}
			</div>

			<h2>Catégories de points</h2>
			<ol class="pile serre">
				{#each m.categories as c, i (c.id)}
					{const name = $derived(c.nom || `catégorie ${i + 1}`)}
					<li class="papier pile serre">
						<div class="champ">
							<label for="{c.id}-nom">Catégorie {i + 1}</label>
							<input id="{c.id}-nom" bind:value={c.nom} maxlength="60" autocomplete="off" aria-invalid={errorOf(`${c.id}-nom`) ? 'true' : undefined} aria-describedby={errorOf(`${c.id}-nom`) ? `e-${c.id}-nom` : undefined} />
							{@render fieldError(`${c.id}-nom`)}
						</div>
						<div class="deux">
							<div class="champ">
								<label for="{c.id}-type">Saisie <span class="sr">de {name}</span></label>
								<select id="{c.id}-type" bind:value={c.type}>
									<option value="nombre">Pavé numérique</option>
									<option value="compteur">Boutons + et −</option>
									<option value="bonus">Bonus à cocher</option>
								</select>
							</div>
							<div class="champ">
								<label for="{c.id}-points">{c.type === 'bonus' ? 'Points du bonus' : 'Multiplié par'}<span class="sr">, {name}</span></label>
								<input id="{c.id}-points" type="number" inputmode="numeric" min="1" bind:value={c.points} aria-describedby={errorOf(`${c.id}-points`) ? `e-${c.id}-points` : undefined} />
								{@render fieldError(`${c.id}-points`)}
							</div>
						</div>
						<label class="coche"><input type="checkbox" bind:checked={c.negatif} />Fait perdre des points<span class="sr">, {name}</span></label>
						{#if m.manches !== 1}
							<label class="coche"><input id="{c.id}-fin" type="checkbox" bind:checked={c.finDePartie} />Comptée une seule fois, à la fin<span class="sr">, {name}</span></label>
							{@render fieldError(`${c.id}-fin`)}
						{/if}
						<div class="rang">
							{#if i > 0}<button class="btn" type="button" aria-label="Monter {name}" onclick={() => moveCategory(i, -1)}><Icon name="haut" /></button>{/if}
							{#if i < m.categories.length - 1}<button class="btn" type="button" aria-label="Descendre {name}" onclick={() => moveCategory(i, 1)}><Icon name="bas" /></button>{/if}
							{#if m.categories.length > 1}<button class="btn" type="button" aria-label="Retirer {name}" onclick={() => removeCategory(i)}>Retirer</button>{/if}
						</div>
					</li>
				{/each}
			</ol>
			{#if m.categories.length < 30}<div><button class="btn" type="button" onclick={addCategory}><Icon name="plus" />Ajouter une catégorie</button></div>{/if}

			<div class="deux">
				<div class="champ">
					<label for="departage">En cas d'égalité</label>
					<select id="departage" value={m.departage?.categorie ?? ''} onchange={(e) => { const v = e.currentTarget.value; m.departage = v ? { categorie: v, sens: m.departage?.sens ?? 'plus-haut' } : null; }}>
						<option value="">Victoire partagée</option>
						{#each m.categories as c, i (c.id)}<option value={c.id}>Départager par {c.nom || `catégorie ${i + 1}`}</option>{/each}
					</select>
				</div>
				{#if m.departage}
					<div class="champ">
						<label for="sens">L'emporte</label>
						<select id="sens" bind:value={m.departage.sens}><option value="plus-haut">Le plus</option><option value="plus-bas">Le moins</option></select>
					</div>
				{/if}
			</div>
			{#if app.account}
				<div class="champ">
					<label for="ou">Enregistrer la feuille dans</label>
					<select id="ou" bind:value={where}>
						{#if original?.partage.type !== 'groupe'}<option value="appareil">{shareName({ type: 'appareil' })}</option>{/if}
						<option value="compte">Mon compte</option>
						{#each app.groups as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
					</select>
				</div>
			{/if}
			<div class="rang">
				<button class="btn principal" type="submit">Enregistrer la feuille</button>
				<a class="btn" href={resolve('/feuilles')}>Abandonner</a>
				{#if original}
					{#if confirming}
						<button class="btn danger" type="button" onclick={deleteSheet}>Supprimer définitivement</button>
						<button class="btn" type="button" onclick={() => (confirming = false)}>Garder la feuille</button>
					{:else}<button class="btn danger" type="button" onclick={() => (confirming = true)}>Supprimer</button>{/if}
				{/if}
			</div>
		</div>

		<section class="essai pile serre" aria-labelledby="essai">
			<h2 id="essai">Essayer</h2>
			{#if trial && trialResult}
				<p>Score : <strong class="chiffres" data-essai>{trialResult.total ?? 'vide'}</strong></p>
				{#each trialRounds as round (round)}
					{#if round === 'F'}<h3>En fin de partie</h3>{/if}
					<Entry
						match={{ ...trial, position: { ...trial.position, manche: round } }}
						participant={trial.participants[0]!}
						result={round === 'F' ? trialResult.final : trialResult.rounds[0]}
						onEnter={(c, v, f) => (trial = enterValue(trial!, round, 'a', c.id, v, f))}
						onNext={() => {}}
					/>
				{/each}
			{:else}<p>Complétez les catégories pour essayer la feuille ici.</p>{/if}
		</section>
	</div>
</form>
{/if}

<style>
	.colonnes {
		display: grid;
		gap: 2rem;
		grid-template-columns: minmax(0, 1fr);
	}
	.deux {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fit, minmax(min(9.5rem, 100%), 1fr));
		align-items: start;
	}
	legend {
		font-weight: 650;
	}
	.pastille {
		width: 1.25rem;
		height: 1.25rem;
		flex: none;
		background: linear-gradient(135deg, var(--ardoise) 50%, var(--cadre) 50%);
		border: 1px solid currentColor;
		border-radius: 0.2rem;
	}
	label.coche {
		font-weight: 400;
	}
	.essai strong {
		font-size: 1.6rem;
	}
	@media (min-width: 60rem) {
		.colonnes {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		}
		.essai {
			position: sticky;
			top: 1rem;
			align-self: start;
		}
	}
</style>
