<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icone from './Icone.svelte';

	let {
		titre,
		ouvert = $bindable(false),
		children
	}: { titre: string; ouvert?: boolean; children: Snippet } = $props();
	const id = $props.id();
	let boite: HTMLDialogElement;

	/* <dialog> gère le piège à focus, Échap et le retour au bouton d'origine. */
	$effect(() => {
		if (ouvert && !boite.open) boite.showModal();
		else if (!ouvert && boite.open) boite.close();
	});
</script>

<dialog
	bind:this={boite}
	aria-labelledby="{id}-t"
	onclose={() => (ouvert = false)}
	onclick={(e) => e.target === boite && (ouvert = false)}
>
	<div class="corps pile">
		<div class="tete">
			<h2 id="{id}-t">{titre}</h2>
			<button class="btn" type="button" aria-label="Fermer" onclick={() => (ouvert = false)}>
				<Icone nom="fermer" />
			</button>
		</div>
		{#if ouvert}{@render children()}{/if}
	</div>
</dialog>

<style>
	dialog {
		width: min(34rem, 100%);
		max-width: 100%;
		max-height: 92dvh;
		margin: auto auto 0;
		padding: 0;
		border: 0;
		border-radius: var(--r3) var(--r3) 0 0;
		background: var(--papier);
		color: var(--encre);
		overflow: auto;
		overscroll-behavior: contain;
	}
	dialog::backdrop {
		background: rgb(8 20 22 / 0.6);
	}
	.corps {
		padding: 1.25rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom));
	}
	.tete {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
	}
	@media (min-width: 40rem) {
		dialog {
			margin: auto;
			border-radius: var(--r3);
		}
	}
</style>
