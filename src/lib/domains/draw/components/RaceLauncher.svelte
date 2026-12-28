<script lang="ts">
	import { type ComponentProps, onDestroy } from 'svelte';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import type RaceType from './Race.svelte';

	let {
		players,
		open = $bindable(false),
		onKeep
	}: Pick<ComponentProps<typeof RaceType>, 'players' | 'open' | 'onKeep'> = $props();

	let Race = $state.raw<typeof RaceType | null>(null);

	/** Gone while the file was loading, or with the dialog open: the page must not believe it is still there. */
	let gone = false;
	onDestroy(() => {
		gone = true;
		open = false;
	});

	/** The race is downloaded when it is first asked for. */
	export async function start() {
		try {
			Race = (await import('./Race.svelte')).default;
			if (!gone) open = true;
		} catch {
			messages.say('Pas de réseau. Réessayez une fois connecté.');
		}
	}
</script>

{#if Race}<Race {players} bind:open {onKeep} />{/if}
