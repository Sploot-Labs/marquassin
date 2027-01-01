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
	const done = $derived(status.phase === 'first' || status.phase === 'groups');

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
			return `Groupe ${g + 1} : ${l.length > 1 ? 'players' : 'player'} ${joinNames(l)}.`;
		});
	}
</script>

<svelte:head><title>Tirer au sort, Marquassin</title></svelte:head>

<div class={['draw', status.phase]}>
	<div class="surface" bind:this={surface}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>
	<div class="head">
		<a class="btn bare" href={resolve('/')} aria-label="Retour à l'accueil"><Icon name="back" /></a>
		<h1>Tirer au sort</h1>
	</div>
	<div class={['word', { top: status.atTop }]}>
		{#if status.phase === 'idle'}<Boar pose="celebrating" onDark />{/if}
		{#if touch}
			<p class="message" role="status">{status.message}</p>
			{#if status.help}<p>{status.help}</p>{/if}
		{:else}
			<p class="message">Qui commence ?</p>
			<p>Un premier joueur ou des groupes, selon le nombre de personnes. Sur un téléphone ou une tablette, on tire avec les doigts.</p>
		{/if}
	</div>
	{#if status.phase === 'idle'}
		<div class="choices">
			<fieldset class="segments">
				<legend class="sr">Que tirer au sort ?</legend>
				{#each [[0, 'Premier joueur'], [2, '2 groupes'], [3, '3 groupes'], [4, '4 groupes']] as const as [v, l] (v)}
					<label class="toggle"><input type="radio" name="groupes" value={v} bind:group={groups} /><span>{l}</span></label>
				{/each}
			</fieldset>
			<button class={['btn', touch ? 'bare' : 'launch']} type="button" onclick={() => ((result = []), (withoutFingers = true))}>{touch ? 'Tirer sans les doigts' : 'Tirer au sort'}</button>
		</div>
	{:else if done}
		<div class="choices"><button class="btn" type="button" onclick={() => tracker?.restart()}>Recommencer</button></div>
	{/if}
</div>

<Dialog title={groups ? `Former ${groups} groupes` : 'Tirer le premier joueur'} bind:open={withoutFingers}>
	<div class="field">
		<label for="personnes">Nombre de joueurs</label>
		<select id="personnes" bind:value={people}>
			{#each { length: 21 - minimum }, i}<option value={i + minimum}>{i + minimum}</option>{/each}
		</select>
	</div>
	<p>Comptez les joueurs autour de la table, dans l'ordre que vous voulez.</p>
	<div role="status" class="result">{#each result as r (r)}<p>{r}</p>{/each}</div>
	<button class="btn primary" type="button" onclick={drawLots}>{result.length ? 'Tirer encore' : 'Tirer au sort'}</button>
</Dialog>

<style>
	.draw {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: #2a170e;
		color: #fff3dc;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.draw :global(:focus-visible),
	.choices .toggle input:focus-visible + span {
		outline-color: var(--slate-focus);
	}
	.first {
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
	.head {
		position: absolute;
		inset: 0 auto auto 0;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: calc(0.25rem + env(safe-area-inset-top)) 0.25rem;
	}
	.head .btn,
	.choices .btn.bare {
		color: inherit;
	}
	h1 {
		font-size: 1.25rem;
	}
	/* Under the fingers, only the message matters. */
	.waiting .head,
	.draw.draw:is(.waiting, .first, .groups) h1 {
		visibility: hidden;
	}
	.word {
		position: absolute;
		inset: 40% var(--gutter) auto;
		transform: translateY(-50%);
		display: grid;
		justify-items: center;
		gap: 0.6rem;
		text-align: center;
		pointer-events: none;
	}
	.word p {
		max-width: 34ch;
	}
	.word .message {
		font-family: var(--title);
		font-size: clamp(2rem, 9vw, 3.25rem);
		line-height: 1.05;
		text-wrap: balance;
	}
	.first .word {
		top: 72%;
	}
	.first .word.top {
		top: 20%;
	}
	:is(.waiting, .groups) .word,
	.draw:not(.idle, .first) .word {
		top: 3.25rem;
	}
	.draw:not(.idle, .first) .message {
		font-size: 1.6rem;
	}
	.choices {
		position: absolute;
		inset: auto var(--gutter) calc(1rem + env(safe-area-inset-bottom));
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		pointer-events: none;
	}
	.choices > * {
		pointer-events: auto;
	}
	.launch {
		min-height: 3.75rem;
		padding-inline: 2rem;
		background: #f2b33d;
		color: #2a170e;
		font-size: 1.2rem;
	}
	.segments {
		justify-content: center;
		color: var(--ink);
	}
	.result {
		font-size: 1.2rem;
		font-weight: 700;
	}
	@media (max-height: 30rem) {
		.idle .word :global(svg) {
			display: none;
		}
		.idle .word {
			top: 34%;
		}
	}
</style>
