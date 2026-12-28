<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		title,
		open = $bindable(false),
		children
	}: { title: string; open?: boolean; children: Snippet } = $props();
	const id = $props.id();
	let box: HTMLDialogElement;

	/* <dialog> handles the focus trap, Escape and the return to the original button. */
	$effect(() => {
		if (open && !box.open) box.showModal();
		else if (!open && box.open) box.close();
	});
</script>

<dialog
	bind:this={box}
	aria-labelledby="{id}-t"
	onclose={() => (open = false)}
	onclick={(e) => e.target === box && (open = false)}
>
	<div class="corps pile">
		<div class="tete">
			<h2 id="{id}-t">{title}</h2>
			<button class="btn" type="button" aria-label="Fermer" onclick={() => (open = false)}>
				<Icon name="fermer" />
			</button>
		</div>
		{#if open}{@render children()}{/if}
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
