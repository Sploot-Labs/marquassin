<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { appeler } from '#lib/etat/api.ts';
	import { app, ecouterDocuments, local, messages } from '#lib/etat/app.svelte.ts';
	import { copier, poserAmbiance, rejouerPartie } from '#lib/etat/outils.ts';
	import { aUneFiche } from '#lib/etat/photo.ts';
	import { estRecue } from '#lib/etat/liens.ts';
	import { mettreDeCote } from '#lib/etat/secours.ts';
	import { ambianceDe } from '#lib/jeux/index.ts';
	import { calculer, manchesOubliees, rienSaisi, type Manche, type Oubli } from '#lib/moteur/calcul.ts';
	import {
		ajouterManche,
		annuler,
		faireCommencer,
		nomManche,
		peutAjouterManche,
		retablir,
		rouvrir,
		saisir,
		saisirPhoto,
		etapes,
		suivant,
		terminer
	} from '#lib/moteur/partie.ts';
	import { fusionnerPartie } from '#lib/moteur/fusion.ts';
	import { ecrireNombre, enumerer, resume } from '#lib/moteur/textes.ts';
	import type { Champ, Participant, Partie, Position, Valeur } from '#lib/moteur/types.ts';
	import { presentationDe } from '#lib/presentation.ts';
	import Icone from '#lib/composants/Icone.svelte';
	import Jeton from '#lib/composants/Jeton.svelte';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Saisie from '#lib/partie/Saisie.svelte';
	import Tableau from '#lib/partie/Tableau.svelte';
	import Resultat from '#lib/partie/Resultat.svelte';
	import Options from '#lib/partie/Options.svelte';

	let partie = $state.raw<Partie | null>(null);
	let etat = $state<'charge' | 'prete' | 'absente'>('charge');
	let options = $state(false);
	let annonce = $state('');
	let echec = $state(false);

	const r = $derived(partie && calculer(partie));
	const pos = $derived(partie?.position);
	const actif = $derived(
		partie?.participants.find((p) => p.id === pos?.participant && !p.retire) ??
			partie?.participants.find((p) => !p.retire)
	);
	const ra = $derived(r?.participants.find((x) => x.participant.id === actif?.id));
	const caseActive = $derived(pos?.manche === 'F' ? ra?.finale : ra?.manches[pos?.manche ?? 0]);
	const finie = $derived(partie?.statut === 'terminee');
	const suite = $derived(partie && r ? suivant(partie, r.finAtteinte) : null);
	const voisin = $derived(
		suite && 'participant' in suite ? partie?.participants.find((p) => p.id === suite.participant) : null
	);

	const oublis = $derived(partie && r && !finie ? manchesOubliees(partie, r) : []);
	/** Seule la manche qui vient de passer est rappelée pendant la saisie. Les autres attendent la fin. */
	const oublisRecents = $derived(
		oublis.filter((o) => o.manche === (pos?.manche === 'F' ? (partie?.manches ?? 0) : (pos?.manche ?? 0)) - 1)
	);
	const nomOubli = (o: Oubli) => `${o.participant.nom}, ${nomManche(partie!.feuille, o.manche).toLowerCase()}`;
	let finOuverte = $state(false);
	/** La partie d'un proche : lui seul peut l'abandonner. */
	const recue = $derived(partie ? estRecue(partie) : false);

	const presentation = $derived(presentationDe(partie?.feuille.id ?? ''));
	/** Garde l'onglet de la manche en cours visible, sans faire bouger la page. */
	const centrer = (ici: boolean) => (b: HTMLElement) => {
		const l = b.parentElement;
		if (ici && l) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
	};

	const idJeu = $derived(partie?.feuille.id);
	const ambiance = $derived(partie ? ambianceDe(partie.feuille) : etat === 'absente' ? 'table' : null);
	$effect(() => {
		if (!ambiance) return;
		local('ambiance', ambiance);
		local('jeu', idJeu ?? '');
		return poserAmbiance(ambiance, idJeu);
	});
	/* L'accueil garde la place de cette partie dès le premier retour. */
	$effect(() => {
		if (!partie) return;
		const avant = local('accueil') ?? '';
		const jeux = /jeux\d/.exec(avant)?.[0] ?? '';
		local('accueil', `${finie ? 'rejouer' : avant.includes('rejouer') ? 'reprise rejouer' : 'reprise'} ${jeux}`.trim());
	});

	const id = () => new URL(location.href).searchParams.get('id') ?? '';

	async function charger() {
		const depot = await app.depot();
		const lue = await depot.lire('partie', id());
		/* Une frappe a pu avoir lieu pendant la lecture : on fusionne. */
		partie = lue && partie?.id === lue.id ? { ...fusionnerPartie(partie, lue), position: partie.position } : lue;
		etat = lue ? 'prete' : 'absente';
	}

	/* Les écritures se suivent, dans l'ordre, sans bloquer l'écran. */
	let file: Promise<unknown> = Promise.resolve();
	function garder(p: Partie) {
		const retirer = mettreDeCote(p);
		file = file
			.then(async () => {
				await (await app.depot()).enregistrer('partie', p);
				retirer();
				echec = false;
			})
			.catch((e) => {
				console.error(e);
				echec = true;
			});
	}
	function modifier(f: (p: Partie) => Partie) {
		if (!partie) return;
		const avant = partie;
		partie = f(partie);
		if (partie !== avant) garder(partie);
	}
	function aller(p: Partial<Position>) {
		modifier((x) => ({ ...x, position: { ...x.position, ...p } }));
	}

	let minuteur: ReturnType<typeof setTimeout> | undefined;
	/** Un seul message après une rafale de touches. */
	function annoncer(champ: string) {
		clearTimeout(minuteur);
		minuteur = setTimeout(() => {
			const t = ra?.total;
			annonce = `${champ}. Total de ${actif?.nom} : ${t == null ? 'vide' : ecrireNombre(t)}.`;
		}, 900);
	}
	function noter(c: Champ, v: Valeur | null, fusion?: string) {
		if (!partie || !actif || !pos) return;
		const { id: qui } = actif;
		const { manche } = pos;
		modifier((x) => saisir(x, manche, qui, c.id, v, fusion));
		const texte = v === null ? 'vide' : Array.isArray(v) ? v.join(', ') || 'aucune' : v === true ? 'oui' : v === false ? 'non' : ecrireNombre(v);
		annoncer(`${c.libelle} : ${texte}`);
	}
	function reculer(f: typeof annuler, verbe: string) {
		const action = f === annuler ? partie?.journal.at(-1) : partie?.refaire.at(-1);
		if (!action) return;
		modifier((x) => f(x));
		clearTimeout(minuteur);
		annonce = `${verbe} : ${action.libelle}.`;
		/* Montre la case concernée, sinon l'annulation passerait inaperçue. */
		const c = action.changements.find((x) => x.c.startsWith('s:'))?.c.slice(2).split('|');
		if (c && partie) {
			const manche: Manche = c[0] === 'F' ? 'F' : Number(c[0]);
			if (manche === 'F' || manche < partie.manches) aller({ participant: c[1]!, manche });
		}
		if (partie && typeof partie.position.manche === 'number' && partie.position.manche >= partie.manches)
			aller({ manche: partie.manches - 1 });
	}
	/** Jeux que ce compte peut lire en photo, avec la version de leur feuille. */
	let photos = $state.raw<Record<string, number>>({});
	const idCompte = $derived(app.compte?.id);
	$effect(() => {
		photos = {};
		if (!idCompte || !idJeu || !aUneFiche(idJeu)) return;
		let fini = false;
		/* Sans réseau ou sans réponse, le bouton n'apparaît pas : la saisie à la main suffit. */
		appeler<{ photos?: Record<string, number> | null }>('GET', '/moi').then(
			(d) => !fini && (photos = d.photos ?? {}),
			() => {}
		);
		return () => (fini = true);
	});
	const photoPossible = $derived(!!partie && pos?.manche !== 'F' && photos[partie.feuille.id] === partie.feuille.version);
	let photo = $state.raw<{ Boite: typeof import('#lib/partie/Photo.svelte').default; qui: Participant; manche: number } | null>(null);
	let photoOuverte = $state(false);
	async function photographier() {
		if (!actif || typeof pos?.manche !== 'number') return;
		const cible = { qui: actif, manche: pos.manche };
		try {
			photo = { Boite: (await import('#lib/partie/Photo.svelte')).default, ...cible };
			photoOuverte = true;
		} catch {
			messages.dire('Pas de réseau. Réessayez une fois connecté, ou saisissez les points à la main.');
		}
	}
	function garderPhoto(valeurs: Record<string, Valeur | null>) {
		if (!photo || !partie) return;
		const { qui, manche } = photo;
		/* Un autre appareil a pu terminer la partie entre-temps. Comme pour une correction, elle se rouvre : la lecture n'est pas perdue. */
		if (partie.statut === 'terminee') {
			modifier((x) => rouvrir(x));
			messages.dire('La partie était terminée. Elle est rouverte avec les points de cette photo.');
		}
		modifier((x) => saisirPhoto(x, manche, qui.id, valeurs));
		annoncer(`Photo de ${qui.nom} enregistrée`);
	}
	/** Tant que rien n'est fait, il n'y a rien à annuler : la barre propose de tirer le premier joueur. */
	const auDepart = $derived(!!partie && !partie.journal.length && !partie.refaire.length);
	const coureurs = $derived(partie?.participants.filter((p) => !p.retire) ?? []);
	let course = $state.raw<typeof import('#lib/tirage/Course.svelte').default | null>(null);
	let courseOuverte = $state(false);
	async function tirer() {
		try {
			course = (await import('#lib/tirage/Course.svelte')).default;
			courseOuverte = true;
		} catch {
			messages.dire('Pas de réseau. Réessayez une fois connecté.');
		}
	}
	function garderOrdre(gagnant: number) {
		const premier = coureurs[gagnant];
		if (!premier) return;
		modifier((x) => faireCommencer(x, premier.id));
		void viser('#joueur-actif');
	}
	async function viser(selecteur: string) {
		await tick();
		document.querySelector<HTMLElement>(selecteur)?.focus({ preventScroll: true });
		scrollTo({ top: 0 });
	}
	/** Un oubli fausserait le résultat, et une partie sans point n'en a pas : on demande d'abord. */
	function finir(quandMeme = false) {
		if (!partie) return;
		finOuverte = !quandMeme && (rienSaisi(partie) || oublis.length > 0);
		if (finOuverte) return;
		modifier((x) => terminer(x));
		void viser('#titre-partie');
	}
	async function abandonner() {
		if (!partie) return;
		const { id: laquelle } = partie;
		await file;
		await (await app.depot()).supprimer('partie', laquelle);
		await goto(resolve('/'), { replaceState: true });
		messages.dire("Partie abandonnée. Elle n'apparaît pas dans l'historique.");
	}
	function avancer() {
		if (!suite) return;
		if (suite.type === 'terminer') return finir();
		if (suite.type === 'nouvelle-manche')
			modifier((x) => {
				const y = ajouterManche(x);
				return { ...y, position: { ...y.position, participant: suite.participant, manche: y.manches - 1 } };
			});
		else aller({ participant: suite.participant, manche: suite.manche });
		scrollTo({ top: 0 });
		const p = partie?.participants.find((x) => x.id === suite.participant);
		annonce = `${p?.nom}, ${nomManche(partie!.feuille, partie!.position.manche).toLowerCase()}.`;
	}
	function corriger(participant: string, manche: Manche) {
		if (partie?.participants.find((p) => p.id === participant)?.retire) {
			messages.dire('Ce joueur est retiré. Remettez-le depuis les options pour corriger ses points.');
			return;
		}
		if (finie) modifier((x) => rouvrir(x));
		modifier((x) => ouvrirManche(x, manche));
		aller({ participant, manche, vue: 'saisie' });
		void viser('#joueur-actif');
	}
	/** Nombre de manches connu : toutes ont leur onglet, même à venir. */
	const toutes = (p: Partie): Manche[] => [
		...Array.from({ length: Math.max(p.manches, p.feuille.manches ?? 0) }, (_, i) => i),
		...(etapes(p).includes('F') ? (['F'] as const) : [])
	];
	const ouvrirManche = (x: Partie, m: Manche) => {
		while (m !== 'F' && m >= x.manches && peutAjouterManche(x)) x = ajouterManche(x);
		return x;
	};
	function choisirManche(m: Manche) {
		modifier((x) => {
			const y = ouvrirManche(x, m);
			return { ...y, position: { ...y.position, manche: m } };
		});
	}
	function nouvelleManche() {
		modifier((x) => {
			const y = ajouterManche(x);
			return { ...y, position: { ...y.position, manche: y.manches - 1 } };
		});
	}

	/* L'écran reste allumé tant que la page est visible et l'option active. */
	$effect(() => {
		if (!app.ecranAllume || !partie || finie || !('wakeLock' in navigator)) return;
		let verrou: WakeLockSentinel | null = null;
		let fini = false;
		const demander = async () => {
			if (document.visibilityState !== 'visible' || (verrou && !verrou.released)) return;
			try {
				const v = await navigator.wakeLock.request('screen');
				if (fini) void v.release();
				else verrou = v;
			} catch {
				/* Batterie faible ou refus : la partie continue normalement. */
			}
		};
		void demander();
		document.addEventListener('visibilitychange', demander);
		return () => {
			fini = true;
			document.removeEventListener('visibilitychange', demander);
			void verrou?.release();
		};
	});

	let vu = $state('');
	$effect(() => {
		const voulu = page.url.searchParams.get('id') ?? '';
		if (voulu === vu) return;
		vu = voulu;
		partie = null;
		etat = 'charge';
		charger().catch((e) => {
			console.error(e);
			etat = 'absente';
		});
	});
	onMount(() =>
		ecouterDocuments((type, qui) => {
			if (type === 'partie' && qui === id()) void charger();
		})
	);

	function clavier(e: KeyboardEvent) {
		if (options || photoOuverte || courseOuverte || finOuverte || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		const t = e.key.toLowerCase();
		if (t === 'z' || t === 'y') {
			e.preventDefault();
			if (t === 'y' || e.shiftKey) reculer(retablir, 'Rétabli');
			else reculer(annuler, 'Annulé');
		}
	}
</script>

<svelte:window onkeydown={clavier} />
<svelte:head>
	<title>{partie ? `${finie ? 'Résultat de' : 'Partie de'} ${partie.feuille.nom}` : 'Partie'}, Marquassin</title>
</svelte:head>

{#if etat === 'absente'}
	<div class="pile vide">
		<h1>Partie introuvable</h1>
		<p>Elle a été supprimée, ou elle se trouve sur un autre appareil. Vous pouvez la chercher dans l'historique ou en commencer une autre.</p>
		<div class="rang">
			<a class="btn principal" href={resolve('/')}>Commencer une partie</a>
			<a class="btn" href={resolve('/historique')}>Voir l'historique</a>
		</div>
	</div>
{:else if !partie || !r || !pos || !actif}
	<div class="pile vide"><h1>Partie</h1><p>Lecture de la partie…</p></div>
{:else}
	{const p = $derived(partie)}
	<div class="tete">
		<a class="btn nu" href={resolve('/')} aria-label="Quitter la partie, elle reste enregistrée"><Icone nom="retour" /></a>
		<h1 id="titre-partie" tabindex="-1">{p.feuille.nom}{#if finie}<span class="sr">, résultat</span>{/if}</h1>
		<button class="btn nu" type="button" onclick={() => (options = true)}><Icone nom="options" />Options</button>
	</div>

	{#if echec}
		<p class="papier erreur alerte" role="alert">
			La dernière saisie n'est pas enregistrée. Libérez de la place sur l'appareil, puis touchez une case pour réessayer. Ne fermez pas cette page.
		</p>
	{/if}

	{#if finie}
		<div class="fin pile ecran">
			<Resultat partie={p} resultats={r} />
			<div class="rang actions">
				<button class="btn principal" type="button" onclick={() => rejouerPartie(p)}>Rejouer avec les mêmes joueurs</button>
				<button class="btn" type="button" onclick={() => copier(resume(p))}>Copier le résumé</button>
				<a class="btn" href={resolve(`/imprimer?partie=${p.id}`)}>Imprimer</a>
				<button class="btn" type="button" onclick={() => { modifier((x) => rouvrir(x)); void viser('#joueur-actif'); }}>Reprendre la partie</button>
			</div>
			<Tableau partie={p} resultats={r} {corriger} />
			{#if p.note}<section class="papier"><h2>Note</h2><p class="note">{p.note}</p></section>{/if}
			<div><a class="btn nu" href={resolve('/')}>Changer de jeu</a></div>
		</div>
	{:else}
		<div class="plateau" data-vue={pos.vue}>
			<div class="ardoise">
				<h2 id="joueur-actif" tabindex="-1"><Jeton {...actif} grand /><span class="qui">{actif.nom}</span></h2>
				<p class="total">
					<span>Total</span>
					<strong class={['chiffres', { rien: ra?.total == null }]} data-total>{ra?.total == null ? 'vide' : ecrireNombre(ra.total)}</strong>
				</p>
				{#if p.feuille.manches !== 1}
					{const liste = $derived(toutes(p))}
					<div class="manches" role="group" aria-label="Manche">
						{#each liste as m (m)}
							{const ici = $derived(m === pos.manche)}
							{const nom = $derived(nomManche(p.feuille, m))}
							{const regle = $derived(m === 'F' ? undefined : presentation.regles?.[m])}
							<button type="button" aria-current={ici ? 'true' : undefined} onclick={() => choisirManche(m)} {@attach centrer(ici)}>
								{#if liste.length <= 4 || ici || m === 'F'}<span>{nom}</span>{:else}<span class="sr">{nom}</span><span aria-hidden="true">{m + 1}</span>{/if}
								{#if regle && (liste.length <= 4 || ici)}<small>{regle}</small>{/if}
							</button>
						{/each}
						{#if p.feuille.manches === null && peutAjouterManche(p)}
							<button type="button" aria-label="Ajouter : {nomManche(p.feuille, p.manches).toLowerCase()}" onclick={nouvelleManche}><Icone nom="plus" /></button>
						{/if}
					</div>
				{/if}
			</div>

			<div class="saisie pile">
				{#if p.participants.length > 1}
					<ul class="ratelier" aria-label="Choisir un joueur">
						{#each r.participants.filter((x) => !x.participant.retire) as x (x.participant.id)}
							{const ici = $derived(x.participant.id === actif.id)}
							<li>
								<button type="button" data-couleur={x.participant.couleur} aria-current={ici ? 'true' : undefined} onclick={() => aller({ participant: x.participant.id })}>
									<Jeton {...x.participant} />
									<span class="chiffres">{#if x.total === null}<span class="sr">vide</span>{:else}{ecrireNombre(x.total)}{/if}</span>
									<span class="petit-nom">{x.participant.nom}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
				{#if photoPossible}
					<div><button class="btn photo" type="button" onclick={photographier}><Icone nom="photo" />Compter avec une photo</button></div>
				{/if}
				{#if oublisRecents[0]}
					<div class="papier rang entre oubli" role="status">
						<p>{nomManche(p.feuille, oublisRecents[0].manche)} : {enumerer(oublisRecents.map((o) => o.participant.nom))} {oublisRecents.length > 1 ? "n'ont" : "n'a"} pas de points.</p>
						<button class="btn" type="button" onclick={() => corriger(oublisRecents[0]!.participant.id, oublisRecents[0]!.manche)}>Compléter</button>
					</div>
				{/if}
				<Saisie partie={p} participant={actif} resultat={caseActive} saisir={noter} valider={avancer} />
				{#if r.finAtteinte}
					<div class="papier rang entre">
						<p>{p.feuille.seuilFin !== undefined && p.feuille.manches === null ? `Un total a atteint ${p.feuille.seuilFin} : la partie peut s'arrêter.` : 'Tout est rempli.'}</p>
						<button class="btn" type="button" onclick={() => finir()}>Voir le résultat</button>
					</div>
				{:else}
					<div class="rang">
						<button class="btn nu" type="button" onclick={() => finir()}>Terminer la partie maintenant</button>
					</div>
				{/if}
			</div>

			<section class="grille" aria-labelledby="t-tableau">
				<h2 id="t-tableau" tabindex="-1">{presentation.titre ?? 'Tableau des scores'}</h2>
				<Tableau partie={p} resultats={r} {corriger} />
			</section>
		</div>

		<div class="barre" role="group" aria-label="Actions de la partie">
			{#if auDepart && coureurs.length > 1}
				<button class="premier" type="button" onclick={tirer}><Icone nom="patte" />Qui commence ?</button>
			{:else}
				<button type="button" aria-disabled={!p.journal.length} onclick={() => reculer(annuler, 'Annulé')}><Icone nom="annuler" />Annuler</button>
				<button type="button" aria-disabled={!p.refaire.length} onclick={() => reculer(retablir, 'Rétabli')}><Icone nom="retablir" />Rétablir</button>
			{/if}
			{#if pos.vue === 'saisie'}
				<button class="vue" type="button" onclick={() => { aller({ vue: 'tableau' }); void viser('#t-tableau'); }}><Icone nom="tableau" />Tableau</button>
			{:else}
				<button class="vue" type="button" onclick={() => { aller({ vue: 'saisie' }); void viser('#joueur-actif'); }}><Icone nom="crayon" />Saisie</button>
			{/if}
			<button class="suivant" type="button" onclick={avancer}>
				{#if suite?.type === 'terminer'}Voir le résultat
				{:else if suite?.type === 'nouvelle-manche'}{nomManche(p.feuille, p.manches)}
				{:else if suite && suite.manche !== pos.manche}{nomManche(p.feuille, suite.manche)}
				{:else}<span class="sr">Joueur suivant : </span><span class="qui">{voisin?.nom}</span>{/if}
				<span class="fleche"><Icone nom="retour" /></span>
			</button>
		</div>
	{/if}

	<Dialogue titre="Options de la partie" bind:ouvert={options}>
		<Options partie={p} {modifier} fermer={() => (options = false)} />
	</Dialogue>
	<Dialogue titre={rienSaisi(p) ? 'Aucun point saisi' : 'Il manque des points'} bind:ouvert={finOuverte}>
		{#if rienSaisi(p)}
			<p>Cette partie n'a pas de score. Continuez-la, {recue ? 'ou revenez-y plus tard.' : 'ou abandonnez-la : elle ne sera pas gardée.'}</p>
			<button class="btn principal" type="button" onclick={() => (finOuverte = false)}>Continuer la partie</button>
			{#if !recue}<button class="btn danger" type="button" onclick={abandonner}>Abandonner la partie</button>{/if}
		{:else}
			<p>Une manche vide n'ajoute rien au total, ce qui peut changer le gagnant. Touchez-la pour la compléter.</p>
			<ul class="pile serre">
				{#each oublis as o (`${o.participant.id}|${o.manche}`)}
					<li><button class="btn manque" type="button" onclick={() => { finOuverte = false; corriger(o.participant.id, o.manche); }}><Jeton {...o.participant} />{nomOubli(o)}</button></li>
				{/each}
			</ul>
			<button class="btn principal" type="button" onclick={() => finir(true)}>Voir le résultat quand même</button>
		{/if}
	</Dialogue>
	{#if course}
		{const Course = $derived(course)}
		<Course joueurs={coureurs} bind:ouvert={courseOuverte} garder={garderOrdre} />
	{/if}
	{#if photo}
		<photo.Boite partie={p} participant={photo.qui} manche={photo.manche} bind:ouvert={photoOuverte} enregistrer={garderPhoto} />
	{/if}
{/if}

<p class="sr" aria-live="polite" data-annonce>{annonce}</p>

<style>
	.vide {
		padding: 1.5rem 1rem;
	}
	.tete {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.25rem;
		padding: calc(0.25rem + env(safe-area-inset-top)) calc(var(--gouttiere) - 0.75rem) 0.25rem;
	}
	.photo {
		width: 100%;
	}
	.tete .btn {
		color: inherit;
	}
	/* Au téléphone, l'en-tête et l'ardoise ne font qu'un, bord à bord. */
	@media (max-width: 63.99rem) {
		.tete {
			background: var(--ardoise);
			color: var(--craie);
		}
		.tete :focus-visible {
			outline-color: var(--focus-ardoise);
			outline-offset: -2px;
		}
		.plateau .ardoise {
			margin-inline: calc(-1 * var(--gouttiere));
			padding-inline: var(--gouttiere);
			border-radius: 0 0 var(--r3) var(--r3);
		}
		.plateau .ardoise::before {
			mask: linear-gradient(transparent, #000 3rem);
		}
		[data-vue='tableau'] {
			padding-top: 0.75rem;
		}
	}
	/* Les lettres évidées du western se brouillent en petit. */
	:global([data-ambiance='rails']) h1 {
		font-family: var(--titre);
	}
	h1 {
		font-family: var(--lettres);
		font-synthesis: none;
		font-size: 1.25rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alerte {
		margin: 0.5rem;
	}
	.fin {
		padding: 0 var(--gouttiere) 2rem;
		max-width: 64rem;
		margin-inline: auto;
	}
	.actions .principal {
		flex: 1 1 100%;
		min-height: 3.5rem;
	}
	.actions .btn {
		flex-grow: 1;
	}
	.note {
		white-space: pre-wrap;
	}

	.plateau {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 0.75rem;
		padding: 0 var(--gouttiere) calc(var(--barre) + 1.5rem + env(safe-area-inset-bottom));
	}
	.ardoise {
		position: sticky;
		top: 0;
		z-index: 5;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem 0.75rem;
		align-items: center;
		padding: 0.5rem 1rem 1rem;
	}
	.ardoise h2 {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		font-size: 1.45rem;
	}
	.qui {
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.total {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		color: var(--craie-2);
	}
	.total strong {
		font-size: 3rem;
		letter-spacing: -0.03em;
		line-height: 1;
		font-weight: 800;
		color: var(--craie);
	}
	.total .rien {
		font-size: 1.35rem;
		letter-spacing: 0;
		line-height: 3rem;
		font-weight: 500;
	}
	/* Les manches en onglets, avec ce qu'elles changent. */
	.manches {
		grid-column: 1 / -1;
		position: relative;
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		scrollbar-width: none;
		margin: -4px;
		padding: 4px;
	}
	.manches button {
		flex: 1 0 auto;
		min-width: 3rem;
		min-height: 2.75rem;
		display: grid;
		place-content: center;
		justify-items: center;
		padding: 0.25rem 0.75rem;
		border: 1.5px solid color-mix(in srgb, var(--craie) 45%, transparent);
		border-radius: var(--r1);
		background: var(--ardoise);
		color: var(--craie);
		font-weight: 700;
		line-height: 1.15;
	}
	.manches small {
		font-size: 0.8125rem;
		font-weight: 450;
	}
	.manches [aria-current] {
		border-color: var(--vif);
		background: var(--vif);
		color: var(--ardoise);
	}
	.grille h2 {
		font-family: var(--lettres);
		font-synthesis: none;
		font-weight: 400;
		font-size: 1.75rem;
		line-height: 1.1;
		padding: 0.25rem 0 0.75rem;
		text-wrap: balance;
	}
	.ratelier {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(4.75rem, 1fr));
		gap: 0.375rem;
	}
	.ratelier button {
		width: 100%;
		height: 100%;
		min-height: 3.25rem;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0 0.3rem;
		padding: 0.4rem 0.5rem;
		border: 1px solid transparent;
		border-radius: var(--r1);
		background: var(--papier);
		font-weight: 750;
		text-align: right;
	}
	/* « −102 » tient sur une ligne, à quatre joueurs sur un petit téléphone. */
	.ratelier .chiffres {
		white-space: nowrap;
	}
	.ratelier :global(.jeton) {
		font-size: 0.8125rem;
	}
	.ratelier button[aria-current] {
		background: var(--joueur);
		color: #fff;
		--jeton-fond: transparent;
	}
	/* Le texte du bouton s'aligne sur celui des plaques. */
	.saisie .btn.nu {
		padding-inline: calc(0.75rem - 2px);
	}
	.petit-nom {
		grid-column: 1 / -1;
		font-size: 0.8125rem;
		font-weight: 500;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
	}
	.entre {
		justify-content: space-between;
	}
	.oubli {
		flex-wrap: nowrap;
		padding: 0.5rem 0.5rem 0.5rem 1rem;
		line-height: 1.3;
	}
	.manque {
		width: 100%;
		justify-content: flex-start;
		text-align: left;
	}

	.barre {
		position: fixed;
		inset: auto 0 0;
		z-index: 10;
		display: grid;
		grid-template-columns: repeat(3, minmax(3.5rem, auto)) minmax(0, 1fr);
		gap: 0.25rem;
		padding: 0.375rem 0.375rem calc(0.375rem + env(safe-area-inset-bottom));
		background: var(--papier);
		box-shadow: 0 -1px 0 var(--trait-doux);
	}
	.barre button {
		min-height: 3.5rem;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.1rem;
		padding: 0.25rem;
		border: 0;
		border-radius: var(--r2);
		background: none;
		font-size: 0.8125rem;
	}
	/* À la place d'« Annuler » et « Rétablir ». */
	.barre .premier {
		grid-column: span 2;
		font-weight: 700;
	}
	.barre button[aria-disabled='true'] {
		color: var(--encre-2);
		cursor: default;
	}
	.barre button:focus-visible {
		outline-offset: -3px;
	}
	.barre .suivant {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		min-width: 0;
		background: var(--bois);
		color: var(--sur-bois);
		font-size: 1.0625rem;
		font-weight: 750;
		line-height: 1.15;
	}
	.fleche {
		rotate: 180deg;
	}

	@media (max-width: 63.99rem) {
		[data-vue='saisie'] .grille,
		[data-vue='tableau'] .saisie,
		[data-vue='tableau'] .ardoise {
			display: none;
		}
	}
	@media (min-width: 64rem) {
		.plateau {
			grid-template-columns: minmax(22rem, 30rem) minmax(0, 1fr);
			grid-template-rows: auto 1fr;
			column-gap: 1.5rem;
			max-width: 90rem;
			margin-inline: auto;
		}
		.tete {
			max-width: 90rem;
			margin-inline: auto;
			padding-inline: calc(var(--gouttiere) - 0.75rem);
		}
		.grille {
			grid-area: 1 / 2 / span 2;
			position: sticky;
			top: 0.5rem;
			align-self: start;
		}
		.barre .vue {
			display: none;
		}
		.barre {
			padding-inline: max(1.5rem, calc((100vw - 90rem) / 2 + 1.5rem));
			grid-template-columns: repeat(2, 5rem) minmax(0, 18rem);
		}
	}
	/* Paysage bas, ou texte très agrandi : rien ne reste collé. */
	@media (max-height: 26rem), (max-width: 18rem) {
		.ardoise {
			position: static;
		}
		.barre {
			position: sticky;
			bottom: 0;
		}
		.plateau {
			padding-bottom: 1rem;
		}
	}
	@media (max-height: 26rem) and (min-width: 30rem) {
		.ardoise {
			position: sticky;
			padding-block: 0.1rem;
			grid-template-columns: minmax(0, 1fr) auto auto;
		}
		.manches {
			grid-column: auto;
			max-width: 45vw;
		}
		.total strong {
			font-size: 1.6rem;
		}
		.tete {
			padding-block: 0;
		}
		/* Une rangée de plaques basses : le pavé remonte au-dessus de la barre. */
		.ratelier button {
			min-height: 2.75rem;
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding-block: 0.1rem;
		}
		.petit-nom {
			grid-column: 2;
			grid-row: 1;
		}
		.ratelier .chiffres {
			grid-column: 3;
		}
		.saisie {
			gap: 0.5rem;
		}
	}
	@media (max-width: 18rem) {
		.barre {
			position: static;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.barre .suivant {
			grid-column: 1 / -1;
		}
	}
</style>
