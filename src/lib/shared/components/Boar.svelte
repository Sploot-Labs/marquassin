<script lang="ts" module>
	/* The mascot. Same outline as static/favicon.svg, always in the colours of the brand. */
	const poses = {
		fete: {
			place: 'translate(15 7) rotate(-18 32 36)',
			tail: 'translate(15 7) rotate(-18 32 36)',
			legs: 'M12 50L9 60M22 51L21 61M36 51L43 61M44 49L53 58',
			eye: 'M38.5 35Q42 30.5 45.5 35'
		},
		cherche: {
			place: 'translate(13 4) rotate(13 32 60)',
			tail: 'translate(13 4) rotate(13 32 60)',
			legs: 'M12 48L10 60M22 50L21 63M37 50L33 66M45 50L43 69',
			eye: ''
		},
		endormie: { place: 'translate(16 17)', tail: 'translate(16 17) rotate(-20 5 42)', legs: '', eye: 'M38.5 33.5Q42 37.5 45.5 33.5' }
	};
</script>

<script lang="ts">
	/** `onDark`: placed on a background that is always dark. */
	let { pose, onDark = false }: { pose: keyof typeof poses; onDark?: boolean } = $props();
	const p = $derived(poses[pose]);
</script>

<svg viewBox="0 0 96 80" class={{ 'sur-sombre': onDark }} aria-hidden="true" focusable="false">
	<path class="corps" transform={p.tail} stroke-width="3.4" fill="none" d="M5 42Q-2 40-1 33" />
	{#if pose === 'fete'}
		<path class="eclats" d="M13 17h.01M88 40h.01M29 6h.01M80 9h.01" />
	{:else if pose === 'cherche'}
		<path class="corps" stroke-width="3.8" d="M80 71h.01M87 71h.01" />
	{/if}
	<g transform={p.place}>
		<path class="corps" stroke-width="7" d={p.legs} />
		<path class="corps robe" stroke-width="4" d="M4 50C4 31 13 20 26 19Q25 12 28 9 38 14 41 22 46 31 55 36L59 35Q61 42 59 49 52 49 46 53H7Q4 53 4 50z" />
		<path class="rayures" d="M11 41Q16 30 28 28.5M16 48.5Q21 39 32 37.5" />
		{#if p.eye}<path class="oeil" d={p.eye} />{:else}<path class="oeil rond" d="M43 35.5h.01" />{/if}
	</g>
</svg>

<style>
	svg {
		--c: light-dark(#4a2817, #f2b33d);
		--r: light-dark(#f2b33d, #4a2817);
		--o: light-dark(#fff, #1c120c);
		flex: none;
		display: block;
		width: 7.5rem;
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.sur-sombre {
		--c: #f2b33d;
		--r: #4a2817;
		--o: #1c120c;
	}
	.corps {
		stroke: var(--c);
	}
	.robe {
		fill: var(--c);
	}
	.rayures {
		stroke: var(--r);
		stroke-width: 4.6;
	}
	.oeil {
		stroke: var(--o);
		stroke-width: 2.6;
	}
	.rond {
		stroke-width: 6.4;
	}
	.eclats {
		stroke: #fff;
		stroke-width: 5;
	}
	@media print {
		svg {
			display: none;
		}
	}
</style>
