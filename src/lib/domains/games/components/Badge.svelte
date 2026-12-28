<script lang="ts">
	import Pictogram from './Pictogram.svelte';

	/** Pictogram of a line, in its colour. Purely decorative: the name is always written next to it. */
	let { icon, tint, small = false }: { icon: string; tint?: string; small?: boolean } = $props();
</script>

<span class={['badge', { petit: small }]} data-teinte={tint} aria-hidden="true"><Pictogram name={icon} /></span>

<style>
	.badge {
		flex: none;
		display: grid;
		place-items: center;
		width: 2.375rem;
		height: 2.375rem;
		border-radius: 0.7rem;
		background: var(--t, var(--bois));
		color: var(--t-encre, var(--sur-bois));
		font-size: 1rem;
	}
	.petit {
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 0.45rem;
		font-size: 0.66rem;
	}
</style>
