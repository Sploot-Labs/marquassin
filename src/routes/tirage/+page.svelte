<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { entier, repartir } from '#lib/moteur/tirage.ts';
	import { enumerer } from '#lib/moteur/textes.ts';
	import { REPOS, suivreDoigts, type Etat } from '#lib/tirage/doigts.ts';
	import Dialogue from '#lib/composants/Dialogue.svelte';
	import Icone from '#lib/composants/Icone.svelte';
	import Marcassin from '#lib/composants/Marcassin.svelte';

	/** 0 pour un premier joueur, sinon le nombre de groupes. */
	let groupes = $state(0);
	let etat = $state.raw<Etat>(REPOS);
	/** Sans écran tactile, le tirage se fait au nombre de joueurs. */
	let tactile = $state(true);
	let toile: HTMLCanvasElement;
	let surface: HTMLElement;
	let suivi: ReturnType<typeof suivreDoigts> | undefined;
	const fini = $derived(etat.phase === 'premier' || etat.phase === 'groupes');

	onMount(() => {
		tactile = navigator.maxTouchPoints > 0;
		suivi = suivreDoigts(toile, surface, {
			groupes: () => groupes,
			sobre: matchMedia('(prefers-reduced-motion: reduce)').matches,
			dire: (e) => (etat = e)
		});
		return () => suivi?.arreter();
	});

	let sansDoigts = $state(false);
	let personnes = $state(4);
	let resultat = $state.raw<string[]>([]);
	const minimum = $derived(Math.max(2, groupes));
	function tirer() {
		const n = Math.max(minimum, personnes);
		if (!groupes) {
			resultat = [`Joueur ${entier(n) + 1} commence.`];
			return;
		}
		const places = repartir(n, groupes);
		resultat = Array.from({ length: groupes }, (_, g) => {
			const l = places.flatMap((x, i) => (x === g ? [String(i + 1)] : []));
			return `Groupe ${g + 1} : ${l.length > 1 ? 'joueurs' : 'joueur'} ${enumerer(l)}.`;
		});
	}
</script>

<svelte:head><title>Tirer au sort, Marquassin</title></svelte:head>

<div class={['tirage', etat.phase]}>
	<div class="surface" bind:this={surface}><canvas bind:this={toile} aria-hidden="true"></canvas></div>
	<div class="tete">
		<a class="btn nu" href={resolve('/')} aria-label="Retour à l'accueil"><Icone nom="retour" /></a>
		<h1>Tirer au sort</h1>
	</div>
	<div class={['mot', { haut: etat.enHaut }]}>
		{#if etat.phase === 'repos'}<Marcassin pose="fete" ardoise />{/if}
		{#if tactile}
			<p class="message" role="status">{etat.message}</p>
			{#if etat.aide}<p>{etat.aide}</p>{/if}
		{:else}
			<p class="message">Qui commence ?</p>
			<p>Un premier joueur ou des groupes, selon le nombre de personnes. Sur un téléphone ou une tablette, on tire avec les doigts.</p>
		{/if}
	</div>
	{#if etat.phase === 'repos'}
		<div class="choix">
			<fieldset class="segments">
				<legend class="sr">Que tirer au sort ?</legend>
				{#each [[0, 'Premier joueur'], [2, '2 groupes'], [3, '3 groupes'], [4, '4 groupes']] as const as [v, l] (v)}
					<label class="bascule"><input type="radio" name="groupes" value={v} bind:group={groupes} /><span>{l}</span></label>
				{/each}
			</fieldset>
			<button class={['btn', tactile ? 'nu' : 'lancer']} type="button" onclick={() => ((resultat = []), (sansDoigts = true))}>{tactile ? 'Tirer sans les doigts' : 'Tirer au sort'}</button>
		</div>
	{:else if fini}
		<div class="choix"><button class="btn" type="button" onclick={() => suivi?.recommencer()}>Recommencer</button></div>
	{/if}
</div>

<Dialogue titre={groupes ? `Former ${groupes} groupes` : 'Tirer le premier joueur'} bind:ouvert={sansDoigts}>
	<div class="champ">
		<label for="personnes">Nombre de joueurs</label>
		<select id="personnes" bind:value={personnes}>
			{#each { length: 21 - minimum }, i}<option value={i + minimum}>{i + minimum}</option>{/each}
		</select>
	</div>
	<p>Comptez les joueurs autour de la table, dans l'ordre que vous voulez.</p>
	<div role="status" class="resultat">{#each resultat as r (r)}<p>{r}</p>{/each}</div>
	<button class="btn principal" type="button" onclick={tirer}>{resultat.length ? 'Tirer encore' : 'Tirer au sort'}</button>
</Dialogue>

<style>
	.tirage {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: #2a170e;
		color: #fff3dc;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.tirage :global(:focus-visible),
	.choix .bascule input:focus-visible + span {
		outline-color: var(--focus-ardoise);
	}
	.premier {
		color: #24130b;
	}
	.surface,
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		touch-action: none;
	}
	.tete {
		position: absolute;
		inset: 0 auto auto 0;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: calc(0.25rem + env(safe-area-inset-top)) 0.25rem;
	}
	.tete .btn,
	.choix .btn.nu {
		color: inherit;
	}
	h1 {
		font-size: 1.25rem;
	}
	/* Sous les doigts, seul le message compte. */
	.attente .tete,
	.tirage.tirage:is(.attente, .premier, .groupes) h1 {
		visibility: hidden;
	}
	.mot {
		position: absolute;
		inset: 40% var(--gouttiere) auto;
		transform: translateY(-50%);
		display: grid;
		justify-items: center;
		gap: 0.6rem;
		text-align: center;
		pointer-events: none;
	}
	.mot p {
		max-width: 34ch;
	}
	.mot .message {
		font-family: var(--titre);
		font-size: clamp(2rem, 9vw, 3.25rem);
		line-height: 1.05;
		text-wrap: balance;
	}
	.premier .mot {
		top: 72%;
	}
	.premier .mot.haut {
		top: 20%;
	}
	:is(.attente, .groupes) .mot,
	.tirage:not(.repos, .premier) .mot {
		top: 3.25rem;
	}
	.tirage:not(.repos, .premier) .message {
		font-size: 1.6rem;
	}
	.choix {
		position: absolute;
		inset: auto var(--gouttiere) calc(1rem + env(safe-area-inset-bottom));
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		pointer-events: none;
	}
	.choix > * {
		pointer-events: auto;
	}
	.lancer {
		min-height: 3.75rem;
		padding-inline: 2rem;
		background: #f2b33d;
		color: #2a170e;
		font-size: 1.2rem;
	}
	.segments {
		justify-content: center;
		color: var(--encre);
	}
	.resultat {
		font-size: 1.2rem;
		font-weight: 700;
	}
	@media (max-height: 30rem) {
		.repos .mot :global(svg) {
			display: none;
		}
		.repos .mot {
			top: 34%;
		}
	}
</style>
