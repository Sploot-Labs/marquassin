<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { app, messages, type Theme } from '#lib/etat/app.svelte.ts';
	import Jeton from '#lib/composants/Jeton.svelte';
	import { RANGS_AVATARS } from '#lib/etat/avatars.ts';
	import Installer from '#lib/composants/Installer.svelte';
	import { telecharger } from '#lib/etat/outils.ts';
	import type { Bilan } from '#lib/stockage/echange.ts';

	let protege = $state<boolean | null>(null);
	let veille = $state(true);
	let bilan = $state<Bilan | null>(null);
	let erreur = $state('');
	let occupe = $state(false);
	/** Un fichier choisi ou une case cochée avant cela serait ignoré. */
	let pret = $state(false);
	$effect(() => void (pret = true));
	onMount(async () => {
		veille = 'wakeLock' in navigator;
		protege = (await navigator.storage?.persisted?.()) ?? false;
	});
	async function exporter() {
		const { exporter: f } = await import('#lib/stockage/echange.ts');
		const s = await f(await app.depot());
		telecharger(`marquassin-${s.exporteLe.slice(0, 10)}.json`, JSON.stringify(s), 'application/json');
		messages.dire('Export téléchargé. Gardez ce fichier en lieu sûr.');
	}
	async function importer(e: Event & { currentTarget: HTMLInputElement }) {
		const champ = e.currentTarget;
		const f = champ.files?.[0];
		if (!f) return;
		erreur = '';
		bilan = null;
		occupe = true;
		try {
			const { importer: lire, TAILLE_MAX } = await import('#lib/stockage/echange.ts');
			if (f.size > TAILLE_MAX) throw new Error('Ce fichier dépasse 20 Mo. Choisissez un export du site.');
			bilan = await lire(await app.depot(), await f.text());
			app.favoris = (await (await app.depot()).reglage<string[]>('favoris')) ?? [];
		} catch (x) {
			erreur = x instanceof Error ? x.message : "L'import a échoué. Réessayez.";
		} finally {
			occupe = false;
			champ.value = '';
		}
	}
	async function proteger() {
		protege = (await navigator.storage?.persist?.()) ?? false;
		if (!protege) messages.dire("Le navigateur a refusé pour l'instant. Installez le site ou exportez vos données.");
	}
	const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
</script>

<svelte:head><title>Réglages, Marquassin</title></svelte:head>
<div class="pile large">
	<h1>Réglages</h1>
	<section class="papier pile" aria-labelledby="affichage">
		<h2 id="affichage">Affichage</h2>
		<fieldset>
			<legend>Thème</legend>
			<div class="segments">
				{#each [['auto', 'Automatique'], ['clair', 'Clair'], ['sombre', 'Sombre']] as const as [v, l] (v)}
					<label class="bascule"><input type="radio" name="theme" value={v} checked={app.theme === v} onchange={() => app.choisirTheme(v as Theme)} /><span>{l}</span></label>
				{/each}
			</div>
		</fieldset>
		<label class="coche">
			<input type="checkbox" checked={app.ecranAllume && veille} disabled={!veille || !pret} onchange={(e) => app.regler('ecranAllume', e.currentTarget.checked)} />
			<span>Garder l'écran allumé pendant une partie{#if !veille}. Ce navigateur ne le permet pas : allongez la mise en veille dans les réglages du téléphone.{/if}</span>
		</label>
		<label class="coche">
			<input type="checkbox" checked={app.daltonien} disabled={!pret} onchange={(e) => app.regler('daltonien', e.currentTarget.checked)} />
			<span>Mode daltonien : un symbole s'ajoute à la couleur de chaque joueur</span>
		</label>
		{#if app.daltonien}<div class="rang" aria-hidden="true">{#each ['rouge', 'bleu', 'vert', 'orange', 'violet'] as c, i (c)}<Jeton couleur={c} symbole={RANGS_AVATARS[i]!} grand />{/each}</div>{/if}
	</section>

	<Installer fixe />

	<section class="papier pile" aria-labelledby="donnees">
		<h2 id="donnees">Vos données</h2>
		<p>
			Vos parties sont enregistrées dans ce navigateur. Vider ses données de navigation les efface, et Safari peut le faire seul après sept jours d'utilisation sans visite. Exportez de temps en temps, installez le site sur l'écran d'accueil, ou créez un <a href={resolve('/compte')}>compte</a>.
		</p>
		<div class="rang">
			<button class="btn principal" type="button" onclick={exporter}>Exporter mes données</button>
			<label class="btn fichier">
				<input type="file" accept="application/json,.json" onchange={importer} disabled={occupe || !pret} />
				{occupe ? 'Import en cours…' : 'Importer un export'}
			</label>
			{#if protege === false}<button class="btn" type="button" onclick={proteger}>Demander une protection</button>{/if}
		</div>
		{#if protege}<p>Le navigateur s'engage à ne pas effacer ces données de lui-même.</p>{/if}
		<p class="discret">L'import ajoute et complète. Il ne remplace jamais une partie plus récente.</p>
		<div role="status">
			{#if bilan}
				<p><strong>Import terminé.</strong> {pluriel(bilan.ajoutes, 'élément')} en plus, {pluriel(bilan.fusionnes, 'élément')} mis à jour, {bilan.refuses.length} refusé{bilan.refuses.length > 1 ? 's' : ''}.</p>
				{#if bilan.refuses.length}<ul>{#each bilan.refuses.slice(0, 10) as r, i (i)}<li>{r.nom} : {r.raison}</li>{/each}</ul>{/if}
			{/if}
		</div>
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	</section>

	<section class="papier pile serre" aria-labelledby="plus">
		<h2 id="plus">Compte et proches</h2>
		<p>{app.compte ? `Connecté en tant que ${app.compte.nom}.` : 'Un compte est facultatif. Il garde vos parties sur plusieurs appareils et ouvre les classements en famille.'}</p>
		<div class="rang">
			<a class="btn" href={resolve('/compte')}>{app.compte ? 'Mon compte' : 'Créer un compte ou se connecter'}</a>
			{#if app.compte}<a class="btn" href={resolve('/joueurs')}>Mes joueurs</a>{/if}
		</div>
	</section>
</div>

<style>
	.large {
		max-width: 46rem;
	}
	legend {
		padding-bottom: 0.35rem;
		font-weight: 650;
	}
	.fichier {
		position: relative;
		overflow: hidden;
	}
	.fichier input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
		font-size: 0;
	}
	.fichier:focus-within {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
</style>
