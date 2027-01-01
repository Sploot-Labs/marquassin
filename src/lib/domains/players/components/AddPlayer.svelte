<script lang="ts">
	import { onMount } from 'svelte';
	import type { Share } from '#lib/shared/model/document.ts';
	import { newId } from '#lib/shared/model/id.ts';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import Icon from '#lib/shared/components/Icon.svelte';
	import { newPlayer } from '../model/appearance.ts';
	import type { Player } from '../model/player.ts';

	let {
		known,
		beside,
		share,
		onAdd
	}: {
		/** Their names are taken. */
		known: Player[];
		/** The colour and the animal of the new player differ from theirs. */
		beside: Player[];
		share: Share;
		onAdd: (player: Player) => void;
	} = $props();

	let name = $state('');
	let error = $state('');
	let input = $state<HTMLInputElement>();
	/** Before that, the browser would send the form itself: the page would reload without the written name. */
	let ready = $state(false);
	onMount(() => void (ready = true));

	/** A second touch while saving would add the player twice. */
	let adding = false;
	/** False if nothing was added. */
	async function add(): Promise<boolean> {
		if (adding) return false;
		const trimmed = name.trim();
		if (!trimmed) {
			error = 'Écrivez un nom, par exemple « Zoé ».';
			return false;
		}
		if (known.some((j) => j.name.toLowerCase() === trimmed.toLowerCase())) {
			error = `« ${trimmed} » existe déjà. Choisissez un autre nom, ou touchez ce joueur dans la liste.`;
			return false;
		}
		const player = newPlayer(trimmed, beside, newId(), share);
		adding = true;
		try {
			await (await app.store()).save('player', player);
		} catch (x) {
			console.error(x);
			error = "Le joueur n'a pas pu être enregistré. Libérez de la place, puis réessayez.";
			return false;
		} finally {
			adding = false;
		}
		onAdd(player);
		name = '';
		error = '';
		return true;
	}

	/** A name written without touching « Ajouter » counts too. False if it cannot be added. */
	export async function addPending(): Promise<boolean> {
		if (!name.trim() || (await add())) return true;
		input?.focus();
		return false;
	}
</script>

<form class="addition" onsubmit={async (e) => { e.preventDefault(); if (await add()) input?.focus(); }}>
	<div class="field">
		<label for="nom">Ajouter un joueur</label>
		<input
			id="nom"
			bind:this={input}
			bind:value={name}
			maxlength="40"
			autocomplete="off"
			autocapitalize="words"
			enterkeyhint="done"
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? 'erreur-nom' : undefined}
		/>
	</div>
	<button class="btn" type="submit" disabled={!ready}><Icon name="plus" /> Ajouter</button>
	{#if error}<p id="erreur-nom" class="error" role="alert">{error}</p>{/if}
</form>

<style>
	.addition {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: end;
		max-width: 34rem;
	}
	.addition .error {
		grid-column: 1 / -1;
	}
</style>
