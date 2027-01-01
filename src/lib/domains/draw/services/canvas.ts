/** What the two draws share for drawing. */

export const INK = '#24130b';
export const CREAM = '#fff3dc';
export const BRIGHT = ['#ff6b5e', '#4fc3f7', '#ffd23f', '#7ddc6f', '#c79bff', '#ff9f43', '#3fe0c5', '#ff8fc7', '#a9c4ff', '#e2e86b'];
export const FULL_TURN = 2 * Math.PI;

export const randomBetween = (a: number, b: number) => a + Math.random() * (b - a);
export const vibrate = (pattern: number | number[]) => void navigator.vibrate?.(pattern);
/** Overshoots a little, then settles. */
export const bounce = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(9 * t));

export function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
	c.fillStyle = color;
	c.beginPath();
	c.arc(x, y, Math.max(0, r), 0, FULL_TURN);
	c.fill();
}

/** Calls `drawFrame` at each refresh, with up-to-date dimensions. Returns what stops it. */
export function animate(
	canvas: HTMLCanvasElement,
	drawFrame: (c: CanvasRenderingContext2D, width: number, height: number, t: number, dt: number) => void
): () => void {
	const c = canvas.getContext('2d')!;
	let previous = performance.now();
	let request = requestAnimationFrame(function next(t) {
		/* Two dots per pixel are enough: beyond that, phones slow down. */
		const d = Math.min(devicePixelRatio || 1, 2);
		const [l, h] = [canvas.clientWidth, canvas.clientHeight];
		if (canvas.width !== Math.round(l * d) || canvas.height !== Math.round(h * d)) {
			canvas.width = Math.round(l * d);
			canvas.height = Math.round(h * d);
		}
		c.setTransform(d, 0, 0, d, 0, 0);
		drawFrame(c, l, h, t, Math.min(0.05, Math.max(0, t - previous) / 1000));
		previous = t;
		request = requestAnimationFrame(next);
	});
	return () => cancelAnimationFrame(request);
}
