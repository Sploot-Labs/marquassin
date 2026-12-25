<script lang="ts">
	import Icone from './Icone.svelte';
	let { couleur, symbole, grand = false }: { couleur: string; symbole: string; grand?: boolean } =
		$props();
</script>

<span class={['jeton', { grand }]} data-couleur={couleur}><Icone nom={symbole} taille={1.05} /></span>

<style>
	.jeton {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 1.9em;
		height: 1.9em;
		border-radius: 50%;
		border: 2px solid #fff;
		box-shadow: 0 0 0 1px #17262b;
		background: var(--joueur, #55626a);
		color: #fff;
		print-color-adjust: exact;
	}
	.grand {
		font-size: 1.35rem;
	}
</style>
