import { messages } from './state/messages.svelte.ts';

export async function copyText(
	text: string,
	doneText = 'Résumé copié.',
	refusedText = "La copie a été refusée par le navigateur. Utilisez l'export CSV ou l'impression."
) {
	try {
		await navigator.clipboard.writeText(text);
		messages.say(doneText);
	} catch {
		messages.say(refusedText);
	}
}

export function downloadFile(name: string, content: string, type: string) {
	const url = URL.createObjectURL(new Blob([content], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
