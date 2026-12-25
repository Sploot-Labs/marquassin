<script lang="ts">
	import Picto from './Picto.svelte';

	/** Pictogramme d'une ligne, dans sa couleur. Purement décoratif : le nom est toujours écrit à côté. */
	let { icone, teinte, petit = false }: { icone: string; teinte?: string; petit?: boolean } = $props();
</script>

<span class={['badge', { petit }]} data-teinte={teinte} aria-hidden="true"><Picto nom={icone} /></span>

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
