<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { AVATAR_NAMES } from '#lib/domains/players/model/avatars.ts';
	import { downloadFile } from '#lib/shared/device.ts';
	import { app, type Theme } from '#lib/shared/state/app.svelte.ts';
	import { messages } from '#lib/shared/state/messages.svelte.ts';
	import type { ImportReport } from '#lib/shared/storage/backup-file.ts';
	import Token from '#lib/domains/players/components/Token.svelte';
	import OldData from '#lib/legacy/OldData.svelte';
	import Install from '#lib/shared/components/Install.svelte';

	let persisted = $state<boolean | null>(null);
	let wakeLockSupported = $state(true);
	let report = $state<ImportReport | null>(null);
	let error = $state('');
	let busy = $state(false);
	/** A file chosen or a box checked before this would be ignored. */
	let ready = $state(false);
	$effect(() => void (ready = true));
	onMount(async () => {
		wakeLockSupported = 'wakeLock' in navigator;
		persisted = (await navigator.storage?.persisted?.()) ?? false;
	});
	async function exportData() {
		const { exportBackup: f } = await import('#lib/shared/storage/backup-file.ts');
		const store = await app.store();
		const s = await f(store);
		/* What could not be converted from the old site is in the export too. */
		const conversion = await store.getSetting<{ kept?: number; skipped?: true }>('conversion');
		if (conversion?.kept || conversion?.skipped) {
			const { readKept } = await import('#lib/legacy/convert-device.ts');
			const kept = await readKept(Boolean(conversion.skipped));
			for (const k of ['matches', 'players', 'sheets'] as const) s[k] = [...s[k], ...kept[k]];
		}
		downloadFile(`marquassin-${s.exportedAt.slice(0, 10)}.json`, JSON.stringify(s), 'application/json');
		messages.say('Export téléchargé. Gardez ce fichier en lieu sûr.');
	}
	async function importData(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		const f = input.files?.[0];
		if (!f) return;
		error = '';
		report = null;
		busy = true;
		try {
			const { importBackup, MAX_SIZE } = await import('#lib/shared/storage/backup-file.ts');
			if (f.size > MAX_SIZE) throw new Error('Ce fichier dépasse 20 Mo. Choisissez un export du site.');
			report = await importBackup(await app.store(), await f.text());
			app.favorites = (await (await app.store()).getSetting<string[]>('favorites')) ?? [];
		} catch (x) {
			error = x instanceof Error ? x.message : "L'import a échoué. Réessayez.";
		} finally {
			busy = false;
			input.value = '';
		}
	}
	async function persistStorage() {
		persisted = (await navigator.storage?.persist?.()) ?? false;
		if (!persisted) messages.say("Le navigateur a refusé pour l'instant. Installez le site ou exportez vos données.");
	}
	const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
</script>

<svelte:head><title>Réglages, Marquassin</title></svelte:head>
<div class="stack wide">
	<h1>Réglages</h1>
	<section class="paper stack" aria-labelledby="affichage">
		<h2 id="affichage">Affichage</h2>
		<fieldset>
			<legend>Thème</legend>
			<div class="segments">
				{#each [['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']] as const as [v, l] (v)}
					<label class="toggle"><input type="radio" name="theme" value={v} checked={app.theme === v} onchange={() => app.chooseTheme(v as Theme)} /><span>{l}</span></label>
				{/each}
			</div>
		</fieldset>
		<label class="check">
			<input type="checkbox" checked={app.keepAwake && wakeLockSupported} disabled={!wakeLockSupported || !ready} onchange={(e) => app.setSetting('keepAwake', e.currentTarget.checked)} />
			<span>Garder l'écran allumé pendant une partie{#if !wakeLockSupported}. Ce navigateur ne le permet pas : allongez la mise en veille dans les réglages du téléphone.{/if}</span>
		</label>
		<label class="check">
			<input type="checkbox" checked={app.colorBlind} disabled={!ready} onchange={(e) => app.setSetting('colorBlind', e.currentTarget.checked)} />
			<span>Mode daltonien : un symbole s'ajoute à la couleur de chaque joueur</span>
		</label>
		{#if app.colorBlind}<div class="line" aria-hidden="true">{#each ['red', 'blue', 'green', 'orange', 'purple'] as c, i (c)}<Token color={c} symbol={AVATAR_NAMES[i]!} large />{/each}</div>{/if}
	</section>

	<OldData />

	<Install always />

	<section class="paper stack" aria-labelledby="donnees">
		<h2 id="donnees">Vos données</h2>
		<p>
			Vos parties sont enregistrées dans ce navigateur. Vider ses données de navigation les efface, et Safari peut le faire seul après sept jours d'utilisation sans visite. Exportez de temps en temps, installez le site sur l'écran d'accueil, ou créez un <a href={resolve('/compte')}>compte</a>.
		</p>
		<div class="line">
			<button class="btn primary" type="button" onclick={exportData}>Exporter mes données</button>
			<label class="btn file">
				<input type="file" accept="application/json,.json" onchange={importData} disabled={busy || !ready} />
				{busy ? 'Import en cours…' : 'Importer un export'}
			</label>
			{#if persisted === false}<button class="btn" type="button" onclick={persistStorage}>Demander une protection</button>{/if}
		</div>
		{#if persisted}<p>Le navigateur s'engage à ne pas effacer ces données de lui-même.</p>{/if}
		<p class="quiet">L'import ajoute et complète. Il ne remplace jamais une partie plus récente.</p>
		<div role="status">
			{#if report}
				<p><strong>Import terminé.</strong> {plural(report.added, 'élément')} en plus, {plural(report.merged, 'élément')} mis à jour, {report.rejected.length} refusé{report.rejected.length > 1 ? 's' : ''}.</p>
				{#if report.rejected.length}<ul>{#each report.rejected.slice(0, 10) as r, i (i)}<li>{r.name} : {r.reason}</li>{/each}</ul>{/if}
			{/if}
		</div>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	</section>

	<section class="paper stack tight" aria-labelledby="plus">
		<h2 id="plus">Compte et proches</h2>
		<p>{app.account ? `Connecté en tant que ${app.account.name}.` : 'Un compte est facultatif. Il garde vos parties sur plusieurs appareils et ouvre les classements en famille.'}</p>
		<div class="line">
			<a class="btn" href={resolve('/compte')}>{app.account ? 'Mon compte' : 'Créer un compte ou se connecter'}</a>
			{#if app.account}<a class="btn" href={resolve('/joueurs')}>Mes joueurs</a>{/if}
		</div>
	</section>
</div>

<style>
	.wide {
		max-width: 46rem;
	}
	legend {
		padding-bottom: 0.35rem;
		font-weight: 650;
	}
	.file {
		position: relative;
		overflow: hidden;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
		font-size: 0;
	}
	.file:focus-within {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
</style>
