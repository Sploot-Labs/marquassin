<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { Value } from '#lib/domains/games/model/sheet.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import type { Match, Participant } from '../model/match.ts';
	import type PhotoReaderType from './PhotoReader.svelte';

	interface Target {
		participant: Participant;
		round: number;
	}
	let {
		match,
		open = $bindable(false),
		onSave
	}: {
		match: Match;
		open?: boolean;
		onSave: (target: Target, values: Record<string, Value | null>) => void;
	} = $props();

	/** Fixed when the photo is asked for: the match can move on while it is read. */
	let photo = $state.raw<(Target & { PhotoReader: typeof PhotoReaderType }) | null>(null);

	/** Gone while the file was loading, or with the dialog open: the page must not believe it is still there. */
	let gone = false;
	onDestroy(() => {
		gone = true;
		open = false;
	});

	export async function start(target: Target) {
		try {
			photo = { PhotoReader: (await import('./PhotoReader.svelte')).default, ...target };
			if (!gone) open = true;
		} catch {
			messages.say('Pas de réseau. Réessayez une fois connecté, ou saisissez les points à la main.');
		}
	}
</script>

{#if photo}
	{const target = $derived(photo)}
	<photo.PhotoReader {match} participant={photo.participant} round={photo.round} bind:open onSave={(values) => onSave(target, values)} />
{/if}
