<script lang="ts">
	let { label, onClear }: { label: string; onClear: () => void } = $props();
</script>

<button class="btn bare small" type="button" aria-label="Vider {label}" onclick={onClear}>Vider</button>
