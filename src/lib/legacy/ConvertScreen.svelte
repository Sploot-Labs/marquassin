<script lang="ts">
	import { onMount } from 'svelte';
	import { callApi } from '#lib/shared/api.ts';
	import { downloadFile } from '#lib/shared/device.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import { convertDevice, oldBackup, skipConversion } from './convert-device.ts';
	import type { OldData } from './old-database.ts';

	interface Props {
		data: OldData;
		/** The site can start. */
		onDone: () => void;
	}
	let { data, onDone }: Props = $props();
	let busy = $state(false);
	let error = $state('');
	/** Number of items left in the old database, once the rest is converted. */
	let kept = $state(0);
	let title: HTMLElement;

	onMount(() => {
		title.focus({ preventScroll: true });
		/* The server counts the devices still waiting, and nothing else. */
		if (data.account && navigator.onLine) callApi('POST', '/client', {}).catch(() => {});
	});

	const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
	const content = $derived(
		[data.matches && plural(data.matches, 'partie'), data.players && plural(data.players, 'joueur'), data.sheets && plural(data.sheets, 'feuille')].filter(Boolean) as string[]
	);
	const one = $derived(data.matches + data.players + data.sheets === 1);
	const sentence = $derived(
		content.length
			? `${one ? 'Votre' : 'Vos'} ${content.length > 1 ? `${content.slice(0, -1).join(', ')} et ${content.at(-1)}` : one ? content[0]!.slice(2) : content[0]} ${one ? 'doit' : 'doivent'} passer au nouveau format.`
			: 'Vos données doivent passer au nouveau format.'
	);

	async function run(task: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await task();
		} catch (e) {
			console.error(e);
			error = e instanceof Error && /onglet/.test(e.message) ? e.message : "La mise à jour n'a pas abouti. Vos données sont intactes.";
		} finally {
			busy = false;
		}
	}
	const start = () =>
		run(async () => {
			const result = await convertDevice();
			if (result.kept) kept = result.kept;
			else {
				messages.say('Vos données sont à jour.');
				onDone();
			}
		});
	const saveCopy = () =>
		run(async () => {
			const backup = await oldBackup();
			downloadFile(`marquassin-${backup.exporteLe.slice(0, 10)}.json`, JSON.stringify(backup), 'application/json');
			messages.say('Copie enregistrée. Gardez ce fichier en lieu sûr.');
		});
	const skip = () =>
		run(async () => {
			await skipConversion();
			onDone();
		});
</script>

<section class="paper stack" aria-labelledby="conversion">
	<h1 id="conversion" tabindex="-1" bind:this={title}>Marquassin fait peau neuve</h1>
	{#if kept}
		<p role="status">
			Vos données sont à jour, sauf {plural(kept, 'élément')} que le site n'a pas su lire. {kept > 1 ? 'Ils restent' : 'Il reste'} sur cet appareil et dans vos exports.
		</p>
		<div class="line"><button class="btn primary" type="button" onclick={onDone}>Continuer</button></div>
	{:else}
		<p>{sentence} Cela prend quelques secondes et marche sans réseau.</p>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<div class="stack tight choices">
			<button class="btn primary" type="button" aria-disabled={busy} onclick={start}>{busy ? 'Un instant…' : error ? 'Réessayer' : 'Mettre à jour mes données'}</button>
			<button class="btn" type="button" aria-disabled={busy} onclick={saveCopy}>{error ? 'Enregistrer une copie' : "Enregistrer une copie d'abord"}</button>
			{#if error}<button class="btn" type="button" aria-disabled={busy} onclick={skip}>Continuer sans ces données</button>{/if}
		</div>
		{#if error}<p class="quiet">Si vous continuez sans elles, elles restent sur cet appareil. Le bouton vous attend dans les réglages.</p>{/if}
	{/if}
</section>

<style>
	section {
		max-width: 32rem;
		margin: 1rem auto;
	}
	h1 {
		outline: none;
	}
	.choices {
		justify-items: start;
	}
</style>
