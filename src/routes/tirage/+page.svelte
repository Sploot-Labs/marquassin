<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { integer, split } from '#lib/domains/draw/model/draw.ts';
	import { type DrawState, IDLE, trackFingers } from '#lib/domains/draw/services/fingers.ts';
	import { joinNames } from '#lib/shared/model/text.ts';
	import Dialog from '#lib/shared/components/Dialog.svelte';
	import Icon from '#lib/shared/components/Icon.svelte';
	import Boar from '#lib/shared/components/Boar.svelte';

	/** 0 for a first player, otherwise the number of groups. */
	let groups = $state(0);
	let status = $state.raw<DrawState>(IDLE);
	/** Without a touch screen, the draw uses the number of players. */
	let touch = $state(true);
	let canvas: HTMLCanvasElement;
	let surface: HTMLElement;
	let tracker: ReturnType<typeof trackFingers> | undefined;
	const done = $derived(status.phase === 'premier' || status.phase === 'groupes');

	onMount(() => {
		touch = navigator.maxTouchPoints > 0;
		tracker = trackFingers(canvas, surface, {
			groups: () => groups,
			reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
			onState: (e) => (status = e)
		});
		return () => tracker?.stop();
	});

	let withoutFingers = $state(false);
	let people = $state(4);
	let result = $state.raw<string[]>([]);
	const minimum = $derived(Math.max(2, groups));
	function drawLots() {
		const n = Math.max(minimum, people);
		if (!groups) {
			result = [`Joueur ${integer(n) + 1} commence.`];
			return;
		}
		const groupOf = split(n, groups);
		result = Array.from({ length: groups }, (_, g) => {
			const l = groupOf.flatMap((x, i) => (x === g ? [String(i + 1)] : []));
			return `Groupe ${g + 1} : ${l.length > 1 ? 'joueurs' : 'joueur'} ${joinNames(l)}.`;
		});
	}
</script>

<svelte:head><title>Tirer au sort, Marquassin</title></svelte:head>

<div class={['tirage', status.phase]}>
	<div class="surface" bind:this={surface}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>
	<div class="tete">
		<a class="btn nu" href={resolve('/')} aria-label="Retour à l'accueil"><Icon name="retour" /></a>
		<h1>Tirer au sort</h1>
	</div>
	<div class={['mot', { haut: status.atTop }]}>
		{#if status.phase === 'repos'}<Boar pose="fete" onDark />{/if}
		{#if touch}
			<p class="message" role="status">{status.message}</p>
			{#if status.help}<p>{status.help}</p>{/if}
		{:else}
			<p class="message">Qui commence ?</p>
			<p>Un premier joueur ou des groupes, selon le nombre de personnes. Sur un téléphone ou une tablette, on tire avec les doigts.</p>
		{/if}
	</div>
	{#if status.phase === 'repos'}
		<div class="choix">
			<fieldset class="segments">
				<legend class="sr">Que tirer au sort ?</legend>
				{#each [[0, 'Premier joueur'], [2, '2 groupes'], [3, '3 groupes'], [4, '4 groupes']] as const as [v, l] (v)}
					<label class="bascule"><input type="radio" name="groupes" value={v} bind:group={groups} /><span>{l}</span></label>
				{/each}
			</fieldset>
			<button class={['btn', touch ? 'nu' : 'lancer']} type="button" onclick={() => ((result = []), (withoutFingers = true))}>{touch ? 'Tirer sans les doigts' : 'Tirer au sort'}</button>
		</div>
	{:else if done}
		<div class="choix"><button class="btn" type="button" onclick={() => tracker?.restart()}>Recommencer</button></div>
	{/if}
</div>

<Dialog title={groups ? `Former ${groups} groupes` : 'Tirer le premier joueur'} bind:open={withoutFingers}>
	<div class="champ">
		<label for="personnes">Nombre de joueurs</label>
		<select id="personnes" bind:value={people}>
			{#each { length: 21 - minimum }, i}<option value={i + minimum}>{i + minimum}</option>{/each}
		</select>
	</div>
	<p>Comptez les joueurs autour de la table, dans l'ordre que vous voulez.</p>
	<div role="status" class="resultat">{#each result as r (r)}<p>{r}</p>{/each}</div>
	<button class="btn principal" type="button" onclick={drawLots}>{result.length ? 'Tirer encore' : 'Tirer au sort'}</button>
</Dialog>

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
	/* Under the fingers, only the message matters. */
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
