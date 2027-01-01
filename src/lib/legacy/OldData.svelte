<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { app } from '#lib/shared/state/app.svelte.ts';
	import type { Conversion } from './convert-device.ts';
	import type { OldData } from './old-database.ts';

	/** In the settings, for those who chose to continue without their old data. */
	let skipped = $state(false);
	let screen = $state.raw<{ Screen: Component<{ data: OldData; onDone: () => void }>; data: OldData } | null>(null);
	onMount(async () => {
		const mark = await (await app.store()).getSetting<Conversion>('conversion');
		skipped = Boolean(mark && 'skipped' in mark);
	});
	async function open() {
		const [{ default: Screen }, { countOld }] = await Promise.all([import('./ConvertScreen.svelte'), import('./convert-device.ts')]);
		screen = { Screen, data: await countOld() };
	}
</script>

{#if screen}
	<screen.Screen data={screen.data} onDone={() => location.reload()} />
{:else if skipped}
	<section class="paper stack" aria-labelledby="anciennes">
		<h2 id="anciennes">Anciennes données</h2>
		<p>Vos parties d'avant la nouvelle version sont encore sur cet appareil.</p>
		<div class="line"><button class="btn primary" type="button" onclick={open}>Mettre à jour mes données</button></div>
	</section>
{/if}
