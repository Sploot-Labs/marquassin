import { DURATION, progressAt, type Scenario } from '../model/draw.ts';
import { animate, CREAM, disc, FULL_TURN, INK, randomBetween } from './canvas.ts';

/** « Prêts ? Partez ! », in seconds, before the runners set off. */
const START = 1.8;
/** Beyond this, several runners share a lane. */
const LANES = 8;

/* The outline of the mascot, on a grid of 64, facing right. */
const BODY = 'M4 50C4 31 13 20 26 19Q25 12 28 9 38 14 41 22 46 31 55 36L59 35Q61 42 59 49 52 49 46 53H7Q4 53 4 50z';
const STRIPES = 'M11 41Q16 30 28 28.5M16 48.5Q21 39 32 37.5';
const TAIL = 'M5 42Q-2 40-1 33';
const LEGS = [[12, 50, 0], [22, 50, 2.4], [37, 50, 3.1], [46, 48, 5.5]] as const;

export interface Entrant {
	nom: string;
	couleur: string;
}

/** Draws the race on `canvas`. `getBottom` gives the height taken by the result, so as not to draw under it. */
export function runRace(
	canvas: HTMLCanvasElement,
	entrants: Entrant[],
	{ winner, runners }: Scenario,
	{ reduced, font, getBottom, onShout, onFinish }: { reduced: boolean; font: string; getBottom: () => number; onShout: (shouted: string) => void; onFinish: () => void }
) {
	const shapes = { body: new Path2D(BODY), stripes: new Path2D(STRIPES), tail: new Path2D(TAIL) };
	const n = runners.length;
	const perLane = Math.ceil(n / LANES);
	const lanes = Math.ceil(n / perLane);
	const last = Math.max(...runners.map((c) => c.finish));
	let start = performance.now();
	let done = false;
	let shouted = '';
	let particles: { x: number; y: number; vx: number; vy: number; r: number; life: number; color: string; fixed?: boolean }[] = [];

	function finish() {
		if (done) return;
		done = true;
		/* Skipping the race puts everyone at the finish. */
		start = Math.min(start, performance.now() - 1000 * (START + last + 3));
		onShout('');
		onFinish();
		if (reduced) return;
		for (let i = 0; i < 110; i++)
			particles.push({
				fixed: true, x: randomBetween(0, canvas.clientWidth), y: randomBetween(-canvas.clientHeight / 2, 0), vx: randomBetween(-40, 40), vy: randomBetween(0, 120),
				r: randomBetween(3, 7), life: 3, color: entrants[i % n]!.couleur
			});
	}

	function drawBoar(
		c: CanvasRenderingContext2D, x: number, y: number, h: number, color: string,
		p: { stride: number; jump: number; tilt: number; dazed: boolean; crown: boolean }
	) {
		c.save();
		c.translate(x, y - p.jump);
		c.rotate(p.tilt);
		c.scale(h / 62, h / 62);
		c.translate(-32, -62);
		c.lineCap = c.lineJoin = 'round';
		for (const [strokeColor, width] of [[INK, 11], [color, 6]] as const) {
			c.strokeStyle = strokeColor;
			c.lineWidth = width;
			c.beginPath();
			for (const [px, py, offset] of LEGS) {
				const a = p.jump > 2 ? 0.9 * Math.sign(px - 28) : Math.sin(p.stride + offset) * 0.75;
				c.moveTo(px, py);
				c.lineTo(px + Math.sin(a) * 11, py + Math.cos(a) * 10);
			}
			c.stroke();
		}
		c.strokeStyle = INK;
		c.lineWidth = 7;
		c.stroke(shapes.tail);
		c.lineWidth = 6;
		c.stroke(shapes.body);
		c.fillStyle = color;
		c.fill(shapes.body);
		c.strokeStyle = 'rgb(255 255 255 / 0.65)';
		c.lineWidth = 3.6;
		c.stroke(shapes.stripes);
		disc(c, 43, 34, 5, '#fff');
		if (p.dazed) {
			c.strokeStyle = INK;
			c.lineWidth = 2;
			c.stroke(new Path2D('M40 31L46 37M46 31L40 37'));
		} else disc(c, 44.5, 34, 2.6, INK);
		if (p.crown) {
			const crown = new Path2D('M24 10L22 -5 29 1 34 -8 39 1 46 -5 44 10z');
			c.fillStyle = '#ffd23f';
			c.fill(crown);
			c.strokeStyle = INK;
			c.lineWidth = 2.5;
			c.stroke(crown);
		}
		c.restore();
	}
	function drawObstacle(c: CanvasRenderingContext2D, x: number, y: number, u: number, kind: number) {
		c.strokeStyle = INK;
		c.lineWidth = 2.5;
		c.lineJoin = 'round';
		c.beginPath();
		if (kind === 0) {
			c.fillStyle = '#b9743a';
			c.roundRect(x - u * 0.6, y - u * 0.8, u * 1.2, u * 0.8, 4);
			c.fill();
			c.moveTo(x - u * 0.6, y - u * 0.4);
			c.lineTo(x + u * 0.6, y - u * 0.4);
			c.stroke();
		} else if (kind === 1) {
			c.fillStyle = CREAM;
			c.rect(x - u * 0.22, y - u * 0.5, u * 0.44, u * 0.5);
			c.fill();
			c.stroke();
			c.fillStyle = '#e5484d';
			c.beginPath();
			c.arc(x, y - u * 0.42, u * 0.55, Math.PI, 0);
			c.closePath();
			c.fill();
			c.stroke();
			disc(c, x - u * 0.2, y - u * 0.65, u * 0.1, '#fff');
			disc(c, x + u * 0.2, y - u * 0.6, u * 0.12, '#fff');
		} else {
			c.fillStyle = '#8b949b';
			c.moveTo(x - u * 0.7, y);
			c.quadraticCurveTo(x - u * 0.5, y - u * 0.9, x, y - u * 0.8);
			c.quadraticCurveTo(x + u * 0.65, y - u * 0.7, x + u * 0.7, y);
			c.closePath();
			c.fill();
			c.stroke();
		}
	}
	function drawLandscape(c: CanvasRenderingContext2D, l: number, h: number, view: number) {
		const sky = c.createLinearGradient(0, 0, 0, h);
		sky.addColorStop(0, '#5bb8ee');
		sky.addColorStop(1, '#cdeffc');
		c.fillStyle = sky;
		c.fillRect(0, 0, l, h);
		const loop = l + 260;
		c.fillStyle = 'rgb(255 255 255 / 0.85)';
		for (let i = 0; i < 7; i++) {
			const x = ((((i * 173 - view * 0.12) % loop) + loop) % loop) - 130;
			const y = h * (0.06 + ((i * 0.37) % 1) * 0.5);
			c.beginPath();
			for (const [a, b, r] of [[0, 0, 24], [26, -9, 30], [56, 0, 22]] as const) {
				c.moveTo(x + a + r, y + b);
				c.arc(x + a, y + b, r, 0, FULL_TURN);
			}
			c.fill();
		}
		for (const [speed, color, r] of [[0.25, '#9ad9a0', 170], [0.45, '#6cc27a', 120]] as const) {
			const stride = r * 1.3;
			const first = Math.floor((view * speed) / stride) - 1;
			for (let i = first; i * stride - view * speed < l + r * 1.2; i++)
				disc(c, i * stride - view * speed, h + r * 0.25, r * (1 + 0.18 * Math.sin(i * 2.1)), color);
		}
	}

	const stop = animate(canvas, (c, l, h, now, dt) => {
		const t = (now - start) / 1000 - START;
		const scale = Math.min(1.8, Math.max(1, l / 390));
		const trackLength = 2600 * scale;
		const [top, footer] = [64, done ? getBottom() : 16];
		const stride = Math.min(150, (h - top - footer) / lanes);
		const ground = stride * (perLane > 1 ? 0.34 : 0.18);
		const laneStep = perLane > 1 ? ground / perLane : 0;
		const bodySize = stride * (perLane > 1 ? 0.42 : 0.5);

		/* After the line, those of the same lane stop one in front of the other. */
		const restOffset = (i: number) => 80 + 75 * (i % perLane);
		const positions = runners.map((r, i) => progressAt(r, t) * trackLength + (t > r.finish ? restOffset(i) * scale * (1 - Math.exp(-(t - r.finish) * 2)) : 0));
		const front = Math.max(...positions);
		const leader = t < DURATION ? positions.indexOf(front) : winner;
		/* Follows the leader, and moves back a little to keep the last one on screen when there is room. */
		const view = Math.min(
			trackLength + (50 + restOffset(perLane - 1)) * scale - l * 0.86,
			Math.max(-l * 0.25, front - l * 0.86, Math.min(front - l * 0.64, Math.min(...positions) - l * 0.25))
		);
		drawLandscape(c, l, h, view);

		const y0 = top + Math.max(0, (h - top - footer - stride * lanes) / 2);
		for (let p = 0; p < lanes; p++) {
			const y = y0 + stride * (p + 1) - ground;
			c.fillStyle = '#8a5230';
			c.fillRect(0, y, l, ground);
			c.fillStyle = '#74421f';
			for (let x = -(((view % 48) + 48) % 48); x < l; x += 48) c.fillRect(x, y + ground * 0.75, 24, ground * 0.25);
			c.fillStyle = '#3fa34d';
			c.fillRect(0, y - 1, l, perLane > 1 ? ground * 0.75 : ground * 0.36);
			for (const [x, columns] of [[-view, 1], [trackLength - view, 2]] as const) {
				if (x < -20 || x > l + 20) continue;
				for (let k = 0; k * 7 < stride * 0.8 - 7; k++)
					for (let j = 0; j < columns; j++) {
						c.fillStyle = (k + j) % 2 ? '#fff' : INK;
						c.fillRect(x + j * 7, y - (k + 1) * 7, 7, 7);
					}
			}
		}

		const labels: { name: string; x: number; y: number; w: number }[] = [];
		const fontSize = Math.max(13, Math.min(17, bodySize * 0.34));
		c.font = `700 ${fontSize}px ${font}`;
		runners.forEach((r, i) => {
			const y = y0 + stride * (Math.floor(i / perLane) + 1) - ground + laneStep * ((i % perLane) + 0.5);
			const x = positions[i]!;
			const { couleur: color, nom: name } = entrants[i]!;
			const visible = (z: number) => z - view > -80 && z - view < l + 80;
			for (const b of r.mud)
				if (visible(b * trackLength)) {
					c.fillStyle = '#4a2817';
					c.beginPath();
					c.ellipse(b * trackLength - view, y + 2, bodySize * 0.7, bodySize * 0.11, 0, 0, FULL_TURN);
					c.fill();
				}
			for (const b of r.acorns) {
				if (x > b * trackLength - 6 || !visible(b * trackLength)) continue;
				const [gx, gy] = [b * trackLength - view, y - bodySize * 0.55 + Math.sin(now / 200) * 3];
				disc(c, gx, gy + 3, bodySize * 0.17, INK);
				disc(c, gx, gy + 3, bodySize * 0.13, '#f2b33d');
				c.fillStyle = '#74421f';
				c.fillRect(gx - bodySize * 0.16, gy - bodySize * 0.1, bodySize * 0.32, bodySize * 0.1);
			}
			let jump = 0;
			let tilt = 0;
			for (const o of r.obstacles) {
				if (visible(o.x * trackLength)) drawObstacle(c, o.x * trackLength - view, y, bodySize * 0.42, o.kind);
				const d = (x - o.x * trackLength) / (bodySize * 1.25);
				if (Math.abs(d) < 1) {
					jump = (1 - d * d) * bodySize * 0.62;
					tilt = d * 0.3;
				}
			}
			const running = t > 0 && t < r.finish;
			const stuck = running && r.mud.some((b) => x > b * trackLength - 10 && x < b * trackLength + 110 * scale);
			const boosted = running && !stuck && r.acorns.some((b) => x > b * trackLength && x < b * trackLength + 230 * scale);
			if (running && !reduced && Math.random() < (stuck || boosted ? 0.6 : 0.12))
				particles.push({
					x: x - bodySize * 0.4, y: y - jump - 2, vx: randomBetween(-90, -20), vy: randomBetween(stuck ? -150 : -60, -20),
					r: randomBetween(2, stuck ? 5 : 4), life: 0.5, color: stuck ? '#4a2817' : boosted ? '#ffd23f' : '#e8d3b0'
				});
			if (boosted) {
				c.strokeStyle = 'rgb(255 255 255 / 0.9)';
				c.lineWidth = 3;
				c.beginPath();
				for (let j = 0; j < 3; j++) {
					const z = y - jump - bodySize * (0.25 + j * 0.25);
					c.moveTo(x - view - bodySize * 0.65, z);
					c.lineTo(x - view - bodySize * randomBetween(1.1, 1.6), z);
				}
				c.stroke();
			}
			if (t > r.finish && i === winner && !reduced) jump = Math.abs(Math.sin(now / 170)) * bodySize * 0.4;
			drawBoar(c, x - view, y, bodySize, color, {
				stride: running ? x / (9 * scale) : t < 0 ? now / 70 : 0,
				jump,
				tilt: stuck ? Math.sin(now / 60) * 0.12 : tilt,
				dazed: stuck,
				crown: i === leader && t > 0.6
			});
			/* A very long name would hide the race: cut it. */
			const shown = name.length > 12 ? `${name.slice(0, 11)}…` : name;
			const w = c.measureText(shown).width + 14;
			labels.push({ name: shown, x: Math.max(4, x - view - bodySize * 0.6 - w), y: y - bodySize * 0.55, w });
		});
		for (const g of particles) {
			g.vy += 400 * dt;
			g.x += g.vx * dt;
			g.y += g.vy * dt;
			g.life -= dt;
			disc(c, g.fixed ? g.x : g.x - view, g.y, g.r, g.color);
		}
		particles = particles.filter((g) => g.life > 0);
		/* Names come in front of everything else. */
		c.textBaseline = 'middle';
		c.textAlign = 'left';
		for (const e of labels) {
			c.fillStyle = '#fff8e8';
			c.beginPath();
			c.roundRect(e.x, e.y - fontSize * 0.7, e.w, fontSize * 1.4, 7);
			c.fill();
			c.fillStyle = INK;
			c.fillText(e.name, e.x + 7, e.y + 1);
		}

		if (done) return;
		const shout = t < -0.7 ? 'Prêts ?' : t < 0.6 ? 'Partez !' : '';
		if (shout !== shouted) onShout((shouted = shout));
		if (t > last + 0.5) finish();
	});
	if (reduced) finish();
	return { skip: finish, stop };
}
