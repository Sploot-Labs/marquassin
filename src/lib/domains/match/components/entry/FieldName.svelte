<script lang="ts">
	let { name, short }: { name: string; short: string } = $props();
</script>

{#if short !== name}<span aria-hidden="true">{short}</span><span class="sr">{name}</span>{:else}{name}{/if}
