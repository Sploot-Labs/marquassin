<script lang="ts" module>
	/** L'événement de Chrome et Edge, absent des types du DOM. */
	interface Invitation extends Event {
		prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}
	const fenetre = globalThis as { invitation?: Invitation };

	/* Un parcours par navigateur, choisi par static/preparer.js avant le premier affichage. */
	const gestes: Record<string, string[]> = {
		ios: ['Touchez le bouton « Partager », un carré avec une flèche vers le haut. Il est parfois rangé dans le menu « … ».', "Choisissez « Sur l'écran d'accueil ».", 'Touchez « Ajouter ».'],
		'safari-mac': ['Ouvrez le menu « Fichier ».', 'Choisissez « Ajouter au Dock », puis « Ajouter ».'],
		'firefox-android': ['Ouvrez le menu de Firefox, les trois points.', "Choisissez « Ajouter à l'écran d'accueil » ou « Installer ».", 'Confirmez.'],
		'firefox-windows': ["Dans la barre d'adresse, cliquez sur l'icône des applications web, à droite.", "Confirmez l'ajout à la barre des tâches.", "Si l'icône n'apparaît pas, mettez Firefox à jour. Elle est absente en navigation privée."],
		'chrome-android': ['Ouvrez le menu du navigateur, les trois points.', "Choisissez « Ajouter à l'écran d'accueil » ou « Installer l'application ».", 'Confirmez.'],
		chrome: ["Dans la barre d'adresse, cliquez sur l'icône d'installation, à droite.", "Si elle n'apparaît pas, ouvrez le menu du navigateur et cherchez « Installer Marquassin »."]
	};
</script>

<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { local, messages } from '#lib/etat/app.svelte.ts';
	import Dialogue from './Dialogue.svelte';
	import Icone from './Icone.svelte';

	/** `fixe` : dans les réglages, la proposition reste même après avoir été masquée sur l'accueil. */
	let { fixe = false }: { fixe?: boolean } = $props();
	let aide = $state(false);
	let mode = $state('');

	async function installer() {
		const invitation = fenetre.invitation;
		if (!invitation) {
			mode = document.documentElement.dataset.installer ?? '';
			aide = true;
			return;
		}
		/* Une invitation ne sert qu'une fois. */
		fenetre.invitation = undefined;
		await invitation.prompt();
	}
	function masquer() {
		local('installer', 'non');
		document.documentElement.dataset.installerMasque = '';
		messages.dire("Vous pourrez l'installer plus tard, depuis les réglages.");
		const titre = document.querySelector<HTMLElement>('main h1');
		titre?.setAttribute('tabindex', '-1');
		titre?.focus({ preventScroll: true });
	}
</script>

<div class={['papier installer', { fixe }]}>
	<img src={asset('favicon.svg')} alt="" width="44" height="44" />
	<p><strong>Marquassin sur l'écran d'accueil</strong> <span class="discret">Il s'ouvre comme une application, même sans réseau.</span></p>
	<button class="btn" type="button" onclick={installer}>Installer</button>
	{#if !fixe}<button class="btn nu" type="button" aria-label="Masquer la proposition d'installation" onclick={masquer}><Icone nom="fermer" /></button>{/if}
</div>

<Dialogue titre="Installer Marquassin" bind:ouvert={aide}>
	<ol class="gestes">
		{#each gestes[mode] ?? [] as g (g)}<li>{g}</li>{/each}
	</ol>
	{#if mode === 'ios' || mode === 'safari-mac'}
		<p>L'application installée a sa propre mémoire. Pour y retrouver les parties déjà jouées ici, exportez-les depuis les <a href={resolve('/reglages')}>réglages</a>, ou créez un <a href={resolve('/compte')}>compte</a>.</p>
	{/if}
</Dialogue>

<style>
	.installer {
		display: none;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem;
	}
	:global([data-installer]) .fixe,
	/* Sur l'accueil, après une première partie terminée : pas avant d'avoir servi. */
	:global([data-installer][data-accueil~='rejouer']:not([data-installer-masque])) .installer {
		display: flex;
	}
	img {
		flex: none;
	}
	p {
		flex: 1;
		max-width: none;
		min-width: 0;
		line-height: 1.3;
		overflow-wrap: normal;
	}
	strong,
	span {
		display: block;
	}
	.gestes {
		display: grid;
		gap: 0.75rem;
		padding-left: 1.5rem;
		list-style: decimal;
	}
	@media (max-width: 29.99rem) {
		p span,
		img {
			display: none;
		}
		.installer {
			gap: 0.25rem;
			padding: 0.5rem 0.25rem 0.5rem 1rem;
		}
		.fixe {
			padding-right: 0.75rem;
		}
	}
	@media print {
		.installer {
			display: none !important;
		}
	}
</style>
