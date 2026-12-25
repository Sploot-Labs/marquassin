<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { app, messages } from '#lib/etat/app.svelte.ts';
	import { nomPartage, poserAmbiance } from '#lib/etat/outils.ts';
	import { categorieVide, modeleVide, verifierModele, versFeuille, type ErreurModele } from '#lib/moteur/createur.ts';
	import ambiances from '#lib/ambiances.json';
	import { calculer, type Manche } from '#lib/moteur/calcul.ts';
	import { creerPartie, nouvelId, saisir } from '#lib/moteur/partie.ts';
	import type { FeuillePerso, ModeleCreateur, Partage, Partie } from '#lib/moteur/types.ts';
	import Icone from '#lib/composants/Icone.svelte';
	import Saisie from '#lib/partie/Saisie.svelte';

	let m = $state<ModeleCreateur>(modeleVide());
	let origine = $state.raw<FeuillePerso | null>(null);
	let ou = $state('appareil');
	let erreurs = $state.raw<ErreurModele[]>([]);
	let confirmer = $state(false);
	let introuvable = $state(false);

	onMount(async () => {
		const id = new URL(location.href).searchParams.get('id');
		const depot = await app.depot();
		ou = app.compte ? 'compte' : 'appareil';
		if (!id) return;
		origine = await depot.lire('feuille', id);
		if (!origine?.feuille.createur) {
			introuvable = true;
			return;
		}
		m = structuredClone(origine.feuille.createur);
		ou = origine.partage.type === 'groupe' ? origine.partage.id : origine.partage.type;
	});
	/* Le choix se voit tout de suite, sur la page entière. */
	$effect(() => poserAmbiance(m.ambiance ?? 'table'));
	const err = (champ: string) => erreurs.find((e) => e.champ === champ)?.message;

	/* Essai en direct : la même saisie et le même calcul que dans une partie. */
	const apercu = $derived.by(() => {
		const s = $state.snapshot(m);
		if (verifierModele({ ...s, nom: s.nom || 'x' }).length) return null;
		return versFeuille({ ...s, nom: s.nom || 'Essai' }, 'essai', 1);
	});
	let essai = $state.raw<Partie | null>(null);
	$effect(() => {
		essai = apercu
			? creerPartie(apercu, [{ id: 'a', nom: 'Exemple', couleur: 'vert', symbole: 'etoile', joueurs: [] }], { type: 'appareil' })
			: null;
	});
	const etapesEssai = $derived<Manche[]>(essai?.feuille.final ? [0, 'F'] : [0]);
	const rEssai = $derived(essai && calculer(essai).participants[0]);

	async function ajouter() {
		m.categories.push(categorieVide(m.categories));
		await tick();
		document.getElementById(`${m.categories.at(-1)!.id}-nom`)?.focus();
	}
	function deplacer(i: number, d: number) {
		const [c] = m.categories.splice(i, 1);
		m.categories.splice(i + d, 0, c!);
	}
	function retirer(i: number) {
		const [c] = m.categories.splice(i, 1);
		if (m.departage?.categorie === c!.id) m.departage = null;
		messages.dire(`Catégorie ${c!.nom || 'sans nom'} retirée.`, {
			libelle: 'Annuler',
			faire: () => m.categories.splice(i, 0, c!)
		});
	}
	async function garder(e: SubmitEvent) {
		e.preventDefault();
		const modele = $state.snapshot(m);
		erreurs = verifierModele(modele);
		if (erreurs.length) {
			await tick();
			document.getElementById(erreurs[0]!.champ)?.focus();
			return;
		}
		const id = origine?.id ?? nouvelId();
		const feuille = versFeuille(modele, id, (origine?.feuille.version ?? 0) + 1);
		const { lireFeuille } = await import('#lib/moteur/schema.ts');
		const l = lireFeuille(feuille);
		if (!l.ok) {
			erreurs = [{ champ: 'nom', message: l.message }];
			return;
		}
		const t = Date.now();
		const partage: Partage = ou === 'appareil' ? { type: 'appareil' } : ou === 'compte' ? { type: 'compte', id: app.compte?.id ?? '' } : { type: 'groupe', id: ou };
		await (await app.depot()).enregistrer('feuille', { id, feuille, partage, creeLe: origine?.creeLe ?? t, modifieLe: Math.max(t, (origine?.modifieLe ?? 0) + 1) });
		messages.dire(origine ? 'Feuille modifiée. Les parties commencées gardent leur ancienne version.' : 'Feuille enregistrée.');
		await goto(resolve('/feuilles'));
	}
	async function supprimer() {
		if (!origine) return;
		await (await app.depot()).supprimer('feuille', origine.id);
		messages.dire('Feuille supprimée. Les parties jouées avec elle sont intactes.');
		await goto(resolve('/feuilles'));
	}
</script>

<svelte:head><title>{origine ? 'Modifier une feuille' : 'Créer une feuille'}, Marquassin</title></svelte:head>

{#snippet erreur(champ: string)}
	{#if err(champ)}<p class="erreur" id="e-{champ}">{err(champ)}</p>{/if}
{/snippet}

{#if introuvable}
	<div class="pile">
		<h1>Feuille introuvable</h1>
		<p>Elle a été supprimée, ou elle n'a pas été faite avec le créateur.</p>
		<div><a class="btn principal" href={resolve('/feuilles')}>Voir mes feuilles</a></div>
	</div>
{:else}
<form class="pile page" onsubmit={garder} novalidate>
	<h1>{origine ? 'Modifier la feuille' : 'Créer une feuille'}</h1>
	{#if erreurs.length}<p class="erreur" role="alert">{erreurs.length} réglage{erreurs.length > 1 ? 's' : ''} à corriger. Le premier est sélectionné.</p>{/if}

	<div class="colonnes">
		<div class="pile">
			<div class="champ">
				<label for="nom">Nom du jeu</label>
				<input id="nom" bind:value={m.nom} maxlength="60" autocomplete="off" aria-invalid={err('nom') ? 'true' : undefined} aria-describedby={err('nom') ? 'e-nom' : undefined} />
				{@render erreur('nom')}
			</div>
			<fieldset>
				<legend>Ambiance</legend>
				<div class="rang">
					{#each Object.entries(ambiances) as [v, a] (v)}
						<label class="bascule"><input type="radio" name="ambiance" checked={(m.ambiance ?? 'table') === v} onchange={() => (m.ambiance = v)} /><span><i class="pastille" data-ambiance={v}></i>{a.nom}</span></label>
					{/each}
				</div>
			</fieldset>
			<div class="deux">
				<div class="champ">
					<label for="min">Joueurs, au moins</label>
					<input id="min" type="number" inputmode="numeric" min="1" max="20" bind:value={m.min} aria-describedby={err('min') ? 'e-min' : undefined} />
					{@render erreur('min')}
				</div>
				<div class="champ">
					<label for="max">Au plus</label>
					<input id="max" type="number" inputmode="numeric" min="1" max="20" bind:value={m.max} aria-describedby={err('max') ? 'e-max' : undefined} />
					{@render erreur('max')}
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
						<input id="manches" type="number" inputmode="numeric" min="1" max="100" aria-label="Nombre de manches" bind:value={() => m.manches, (v) => (m.manches = v ?? 0)} aria-describedby={err('manches') ? 'e-manches' : undefined} />
					{/if}
					{@render erreur('manches')}
				</div>
				{#if m.manches !== 1}
					<div class="champ">
						<label class="coche"><input type="checkbox" checked={m.seuil !== null} onchange={(e) => (m.seuil = e.currentTarget.checked ? 100 : null)} />Fin à un certain total</label>
						{#if m.seuil !== null}
							<input id="seuil" type="number" inputmode="numeric" aria-label="Total qui arrête la partie" bind:value={() => m.seuil, (v) => (m.seuil = v ?? NaN)} aria-describedby={err('seuil') ? 'e-seuil' : undefined} />
						{/if}
						{@render erreur('seuil')}
					</div>
				{/if}
			</div>

			<h2>Catégories de points</h2>
			<ol class="pile serre">
				{#each m.categories as c, i (c.id)}
					{const nom = $derived(c.nom || `catégorie ${i + 1}`)}
					<li class="papier pile serre">
						<div class="champ">
							<label for="{c.id}-nom">Catégorie {i + 1}</label>
							<input id="{c.id}-nom" bind:value={c.nom} maxlength="60" autocomplete="off" aria-invalid={err(`${c.id}-nom`) ? 'true' : undefined} aria-describedby={err(`${c.id}-nom`) ? `e-${c.id}-nom` : undefined} />
							{@render erreur(`${c.id}-nom`)}
						</div>
						<div class="deux">
							<div class="champ">
								<label for="{c.id}-type">Saisie <span class="sr">de {nom}</span></label>
								<select id="{c.id}-type" bind:value={c.type}>
									<option value="nombre">Pavé numérique</option>
									<option value="compteur">Boutons + et −</option>
									<option value="bonus">Bonus à cocher</option>
								</select>
							</div>
							<div class="champ">
								<label for="{c.id}-points">{c.type === 'bonus' ? 'Points du bonus' : 'Multiplié par'}<span class="sr">, {nom}</span></label>
								<input id="{c.id}-points" type="number" inputmode="numeric" min="1" bind:value={c.points} aria-describedby={err(`${c.id}-points`) ? `e-${c.id}-points` : undefined} />
								{@render erreur(`${c.id}-points`)}
							</div>
						</div>
						<label class="coche"><input type="checkbox" bind:checked={c.negatif} />Fait perdre des points<span class="sr">, {nom}</span></label>
						{#if m.manches !== 1}
							<label class="coche"><input id="{c.id}-fin" type="checkbox" bind:checked={c.finDePartie} />Comptée une seule fois, à la fin<span class="sr">, {nom}</span></label>
							{@render erreur(`${c.id}-fin`)}
						{/if}
						<div class="rang">
							{#if i > 0}<button class="btn" type="button" aria-label="Monter {nom}" onclick={() => deplacer(i, -1)}><Icone nom="haut" /></button>{/if}
							{#if i < m.categories.length - 1}<button class="btn" type="button" aria-label="Descendre {nom}" onclick={() => deplacer(i, 1)}><Icone nom="bas" /></button>{/if}
							{#if m.categories.length > 1}<button class="btn" type="button" aria-label="Retirer {nom}" onclick={() => retirer(i)}>Retirer</button>{/if}
						</div>
					</li>
				{/each}
			</ol>
			{#if m.categories.length < 30}<div><button class="btn" type="button" onclick={ajouter}><Icone nom="plus" />Ajouter une catégorie</button></div>{/if}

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
			{#if app.compte}
				<div class="champ">
					<label for="ou">Enregistrer la feuille dans</label>
					<select id="ou" bind:value={ou}>
						{#if origine?.partage.type !== 'groupe'}<option value="appareil">{nomPartage({ type: 'appareil' })}</option>{/if}
						<option value="compte">Mon compte</option>
						{#each app.groupes as g (g.id)}<option value={g.id}>Groupe {g.nom}</option>{/each}
					</select>
				</div>
			{/if}
			<div class="rang">
				<button class="btn principal" type="submit">Enregistrer la feuille</button>
				<a class="btn" href={resolve('/feuilles')}>Abandonner</a>
				{#if origine}
					{#if confirmer}
						<button class="btn danger" type="button" onclick={supprimer}>Supprimer définitivement</button>
						<button class="btn" type="button" onclick={() => (confirmer = false)}>Garder la feuille</button>
					{:else}<button class="btn danger" type="button" onclick={() => (confirmer = true)}>Supprimer</button>{/if}
				{/if}
			</div>
		</div>

		<section class="essai pile serre" aria-labelledby="essai">
			<h2 id="essai">Essayer</h2>
			{#if essai && rEssai}
				<p>Score : <strong class="chiffres" data-essai>{rEssai.total ?? 'vide'}</strong></p>
				{#each etapesEssai as manche (manche)}
					{#if manche === 'F'}<h3>En fin de partie</h3>{/if}
					<Saisie
						partie={{ ...essai, position: { ...essai.position, manche } }}
						participant={essai.participants[0]!}
						resultat={manche === 'F' ? rEssai.finale : rEssai.manches[0]}
						saisir={(c, v, f) => (essai = saisir(essai!, manche, 'a', c.id, v, f))}
						valider={() => {}}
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
