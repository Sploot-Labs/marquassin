<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head><title>Page introuvable, Marquassin</title></svelte:head>
<div class="pile">
	<h1>{page.status === 404 ? 'Page introuvable' : 'Cette page ne répond pas'}</h1>
	<p>Vos parties sont intactes. Revenez à l'accueil pour les retrouver.</p>
	<div><a class="btn principal" href={resolve('/')}>Revenir à l'accueil</a></div>
</div>
