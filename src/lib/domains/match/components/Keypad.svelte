<script lang="ts">
	import { formatNumber } from '#lib/shared/model/text.ts';
	import Icon from '#lib/shared/components/Icon.svelte';

	let {
		name,
		value,
		negative,
		shortcuts,
		onChange,
		onNewTyping,
		target
	}: {
		name: string;
		value: number | null;
		negative: boolean;
		shortcuts: number[];
		onChange: (n: number | null) => void;
		onNewTyping: () => void;
		/** Changes with the target cell: the next digit typed replaces the value. */
		target: string;
	} = $props();

	let text = $state('');
	let started = $state(false);
	let minus = $state(false);
	$effect(() => {
		void target;
		started = false;
		minus = false;
	});

	function publish(t: string) {
		text = t;
		started = true;
		onChange(t === '' ? null : Number(t) * (minus ? -1 : 1));
	}
	function digit(n: number) {
		/* Coming back to a filled cell: the first digit replaces it. */
		if (!started) {
			onNewTyping();
			if (value !== null) minus = false;
			text = '';
		}
		const t = `${text === '0' ? '' : text}${n}`;
		if (t.length <= 6) publish(t);
	}
	function erase() {
		if (!started) {
			onNewTyping();
			minus = (value ?? 0) < 0;
			text = value === null ? '' : String(Math.abs(value));
		}
		publish(text.slice(0, -1));
		if (text === '') minus = false;
	}
	function toggleSign() {
		if (!started && value !== null) {
			onNewTyping();
			minus = value >= 0;
			publish(String(Math.abs(value)));
		} else {
			minus = !minus;
			if (text !== '') publish(text);
		}
	}
	function add(n: number) {
		onNewTyping();
		started = false;
		onChange((value ?? 0) + n);
	}
</script>

<div class="pave" role="group" aria-label="Pavé numérique, {name}">
	{#if shortcuts.length}
		<div class="raccourcis">
			{#each shortcuts as r (r)}
				<button class="btn chiffres" type="button" aria-label="+{r} à {name}" onclick={() => add(r)}
					>+{formatNumber(r)}</button
				>
			{/each}
		</div>
	{/if}
	{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as n (n)}
		<button class="btn chiffres" type="button" onclick={() => digit(n)}>{n}</button>
	{/each}
	{#if negative}
		<button class="btn" type="button" aria-pressed={value === null || started ? minus : value < 0} aria-label="Nombre négatif" onclick={toggleSign}>+/−</button>
	{:else}<span></span>{/if}
	<button class="btn chiffres" type="button" onclick={() => digit(0)}>0</button>
	<button class="btn" type="button" aria-label="Effacer le dernier chiffre" onclick={erase}><Icon name="effacer" /></button>
</div>

<style>
	.pave {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.375rem;
		width: 100%;
		margin-left: auto;
		padding-top: 0.375rem;
		/* Brought near the bottom bar, it leaves the filled cell visible above. */
		scroll-margin-bottom: -1rem;
	}
	.btn {
		font-size: 1.5rem;
		min-height: var(--touche, 3.5rem);
		min-width: 0;
		padding: 0.25rem;
	}
	.btn[aria-pressed='true'] {
		background: var(--choisi);
		border-color: var(--choisi);
		color: var(--sur-choisi);
	}
	.raccourcis {
		grid-column: 1 / -1;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 0.375rem;
	}
	.raccourcis .btn {
		font-size: 1.1rem;
	}
	/* Phone on its side: two rows of six. */
	@media (max-height: 26rem) and (min-width: 30rem) {
		.pave {
			grid-template-columns: repeat(6, minmax(0, 1fr));
			padding-top: 0;
		}
		.btn {
			min-height: 2.75rem;
			font-size: 1.25rem;
		}
	}
</style>
