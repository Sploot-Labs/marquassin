/** Ce que les deux tirages partagent pour dessiner. */

export const ENCRE = '#24130b';
export const CREME = '#fff3dc';
export const VIVES = ['#ff6b5e', '#4fc3f7', '#ffd23f', '#7ddc6f', '#c79bff', '#ff9f43', '#3fe0c5', '#ff8fc7', '#a9c4ff', '#e2e86b'];
export const TOUR = 2 * Math.PI;

export const entre = (a: number, b: number) => a + Math.random() * (b - a);
export const vibrer = (motif: number | number[]) => void navigator.vibrate?.(motif);
/** Dépasse un peu son but, puis s'y pose. */
export const rebond = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(9 * t));

export function disque(c: CanvasRenderingContext2D, x: number, y: number, r: number, couleur: string) {
	c.fillStyle = couleur;
	c.beginPath();
	c.arc(x, y, Math.max(0, r), 0, TOUR);
	c.fill();
}

/** Appelle `image` à chaque rafraîchissement, avec les dimensions à jour. Rend de quoi arrêter. */
export function animer(
	toile: HTMLCanvasElement,
	image: (c: CanvasRenderingContext2D, largeur: number, hauteur: number, t: number, dt: number) => void
): () => void {
	const c = toile.getContext('2d')!;
	let avant = performance.now();
	let demande = requestAnimationFrame(function suivante(t) {
		/* Deux points par pixel suffisent : au-delà, les téléphones ralentissent. */
		const d = Math.min(devicePixelRatio || 1, 2);
		const [l, h] = [toile.clientWidth, toile.clientHeight];
		if (toile.width !== Math.round(l * d) || toile.height !== Math.round(h * d)) {
			toile.width = Math.round(l * d);
			toile.height = Math.round(h * d);
		}
		c.setTransform(d, 0, 0, d, 0, 0);
		image(c, l, h, t, Math.min(0.05, Math.max(0, t - avant) / 1000));
		avant = t;
		demande = requestAnimationFrame(suivante);
	});
	return () => cancelAnimationFrame(demande);
}
