<script lang="ts">
	import { tick } from 'svelte';
	import { commencerPar, scenario } from '#lib/moteur/tirage.ts';
	import { courir } from './course.ts';

	let {
		joueurs,
		ouvert = $bindable(false),
		garder
	}: { joueurs: { id: string; nom: string; couleur: string; joueurs?: unknown[] }[]; ouvert?: boolean; garder: (gagnant: number) => void } = $props();

	const id = $props.id();
	let boite: HTMLDialogElement;
	let toile = $state<HTMLCanvasElement>();
	let couleurs = $state<HTMLElement>();
	let carte = $state<HTMLElement>();
	let titre = $state<HTMLElement>();
	let bouton = $state<HTMLElement>();
	let gagnant = $state<number | null>(null);
	let cri = $state('');
	let course: ReturnType<typeof courir> | undefined;

	$effect(() => {
		if (ouvert && !boite.open) boite.showModal();
		else if (!ouvert && boite.open) boite.close();
	});
	$effect(() => {
		if (!ouvert || !toile) return;
		partir();
		return () => course?.arreter();
	});

	function partir() {
		course?.arreter();
		gagnant = null;
		const s = scenario(joueurs.length);
		course = courir(
			toile!,
			joueurs.map((j, i) => ({
				nom: j.nom,
				couleur: getComputedStyle(couleurs!.children[i]!).getPropertyValue('--joueur').trim() || '#55626a'
			})),
			s,
			{
				sobre: matchMedia('(prefers-reduced-motion: reduce)').matches,
				police: getComputedStyle(boite).fontFamily,
				bas: () => (carte?.offsetHeight ?? 0) + 32,
				crier: (m) => (cri = m),
				finir: () => {
					gagnant = s.gagnant;
					void tick().then(() => titre?.focus({ preventScroll: true }));
				}
			}
		);
	}
	async function refaire() {
		partir();
		await tick();
		bouton?.focus({ preventScroll: true });
	}
</script>

<dialog bind:this={boite} aria-labelledby="{id}-t" onclose={() => (ouvert = false)}>
	{#if ouvert}
		<canvas bind:this={toile} aria-hidden="true"></canvas>
		<div hidden bind:this={couleurs}>{#each joueurs as j (j.id)}<i data-couleur={j.couleur}></i>{/each}</div>
		<p class="cri" aria-hidden="true">{cri}</p>
		{#if gagnant === null}
			<h2 class="sr" id="{id}-t">Course en cours</h2>
			<!-- svelte-ignore a11y_autofocus -->
			<button class="btn passer" type="button" autofocus bind:this={bouton} onclick={() => course?.passer()}>Passer la course</button>
		{:else}
			<div class="carte pile serre" bind:this={carte}>
				<h2 id="{id}-t" tabindex="-1" bind:this={titre}>{joueurs[gagnant]!.nom} {(joueurs[gagnant]!.joueurs?.length ?? 1) > 1 ? 'commencent' : 'commence'} !</h2>
				<p>Ordre du tour : {commencerPar(joueurs, gagnant).map((j) => j.nom).join(', ')}.</p>
				<div class="rang">
					<button class="btn principal" type="button" onclick={() => (garder(gagnant!), (ouvert = false))}>Garder cet ordre</button>
					<button class="btn" type="button" onclick={refaire}>Refaire la course</button>
					<button class="btn nu" type="button" onclick={() => (ouvert = false)}>Fermer</button>
				</div>
			</div>
		{/if}
	{/if}
</dialog>

<style>
	dialog {
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		overflow: hidden;
		background: #86d0f5;
		color: var(--encre);
	}
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.passer {
		position: absolute;
		top: calc(0.5rem + env(safe-area-inset-top));
		right: 0.75rem;
	}
	.cri {
		position: absolute;
		inset: 38% 0 auto;
		max-width: none;
		text-align: center;
		font-family: var(--titre);
		font-size: clamp(3rem, 14vw, 5.5rem);
		line-height: 1;
		color: #fff;
		-webkit-text-stroke: 0.6rem #24130b;
		paint-order: stroke fill;
		pointer-events: none;
	}
	.carte {
		position: absolute;
		inset: auto 0.75rem calc(0.75rem + env(safe-area-inset-bottom));
		max-width: 34rem;
		max-height: 60%;
		overflow: auto;
		margin-inline: auto;
		padding: 1.25rem;
		background: var(--papier);
		border-radius: var(--r3);
		overflow-wrap: anywhere;
		animation: monter 0.4s ease-out;
	}
	h2 {
		font-family: var(--titre);
		font-size: 1.9rem;
	}
	@keyframes monter {
		from {
			opacity: 0;
			transform: translateY(3rem);
		}
	}
</style>
