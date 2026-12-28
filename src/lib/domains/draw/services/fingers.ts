import { integer, split } from '../model/draw.ts';
import { animate, bounce, BRIGHT, CREAM, disc, FULL_TURN, INK, randomBetween, vibrate } from './canvas.ts';

export interface DrawState {
	phase: 'repos' | 'attente' | 'tirage' | 'premier' | 'groupes';
	message: string;
	help?: string;
	/** The winning finger is at the bottom: the text goes to the top. */
	atTop?: boolean;
}
interface Finger {
	x: number;
	y: number;
	color: string;
	placedAt: number;
	glow: number;
	group: number;
}

/** Nobody moves during this time, then the ring fills up. In milliseconds. */
const CALM = 900;
const COUNTDOWN = 2100;
/** The heart beats faster and faster while the ring fills up. In milliseconds since its start. */
const BEATS = [0, 480, 880, 1210, 1480, 1700, 1880];
/** One tap per step of the draw, stronger as the picture slows down. `share` goes from 0 to 1. */
const tap = (share: number) => vibrate(Math.round(15 + 30 * share));
const BACKGROUND = '#2a170e';
const NUMBERS = ['deux', 'trois', 'quatre'];
export const IDLE: DrawState = {
	phase: 'repos',
	message: 'Posez chacun un doigt',
	help: 'Gardez-le posé. Le tirage part tout seul dès que personne ne bouge plus.'
};

/** Follows the fingers placed on `surface` and draws the result. `groups` is 0 for a first player. */
export function trackFingers(
	canvas: HTMLCanvasElement,
	surface: HTMLElement,
	{ groups, reduced, onState }: { groups: () => number; reduced: boolean; onState: (e: DrawState) => void }
) {
	const fingers = new Map<string, Finger>();
	let phase: DrawState['phase'] = 'repos';
	let since = 0;
	let winner: Finger | null = null;
	let order: Finger[] = [];
	let instants: number[] = [];
	let step = -1;
	let sparks: { x: number; y: number; vx: number; vy: number; r: number; a: number; s: number; color: string }[] = [];
	let size = { l: 0, h: 0 };
	const minimum = () => Math.max(2, groups());

	function setState(e: DrawState) {
		phase = e.phase;
		since = performance.now();
		onState(e);
	}
	function restart(help = IDLE.help) {
		vibrate(0);
		fingers.clear();
		winner = null;
		sparks = [];
		setState({ ...IDLE, help });
	}
	const done = () => phase === 'premier' || phase === 'groupes';
	/** One finger more or less: everything starts again. */
	function onFingersChanged() {
		if (!fingers.size) return restart();
		const n = minimum();
		step = -1;
		setState({ phase: 'attente', message: fingers.size < n ? `Il en faut au moins ${NUMBERS[n - 2]}` : 'On ne bouge plus' });
	}
	function putDown(id: string, x: number, y: number) {
		if (done()) {
			/* Leaves time to read the result. */
			if (performance.now() - since < 1500) return;
			restart();
		}
		const taken = new Set([...fingers.values()].map((d) => d.color));
		const color = BRIGHT.find((v) => !taken.has(v)) ?? BRIGHT[fingers.size % BRIGHT.length]!;
		fingers.set(id, { x, y, color, placedAt: performance.now(), glow: 0, group: 0 });
		onFingersChanged();
		vibrate(35);
	}
	function lift(id: string) {
		if (done() || !fingers.delete(id)) return;
		vibrate(0);
		onFingersChanged();
	}

	function drawLots() {
		const all = [...fingers.values()];
		step = -1;
		if (groups()) {
			split(all.length, groups()).forEach((g, i) => (all[i]!.group = g));
			setState({ phase: 'tirage', message: 'Et les groupes sont…' });
			return;
		}
		/* The light turns around the screen and slows down to the finger already drawn. */
		const [cx, cy] = [size.l / 2, size.h / 2];
		all.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
		const g = integer(all.length);
		const stride = reduced ? 1 : 15;
		winner = all[g]!;
		order = Array.from({ length: stride }, (_, k) => all[(((g - (stride - 1 - k)) % all.length) + all.length) % all.length]!);
		let t = 0;
		instants = order.map((_, k) => {
			const start = t;
			t += 60 * 1.16 ** k;
			return start;
		});
		instants.push(reduced ? 0 : t + 350);
		setState({ phase: 'tirage', message: 'Et c\'est…' });
	}
	function burst(x: number, y: number, n: number, force: number, colors: string[]) {
		if (reduced) return;
		for (let i = 0; i < n; i++) {
			const a = Math.random() * FULL_TURN;
			const v = force * randomBetween(0.25, 1);
			sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - force / 4, r: randomBetween(3, 10), a, s: randomBetween(-7, 7), color: colors[i % colors.length]! });
		}
	}
	function reveal() {
		if (winner) {
			vibrate([40, 50, 400]);
			burst(winner.x, winner.y, 90, 1000, [CREAM, ...BRIGHT]);
			setState({
				phase: 'premier',
				message: 'À toi de commencer !',
				help: 'Levez les doigts, puis reposez-les pour recommencer.',
				atTop: winner.y > size.h / 2
			});
			return;
		}
		/* As many taps as groups. */
		vibrate(Array.from({ length: groups() * 2 - 1 }, () => 90));
		for (const d of fingers.values()) {
			d.color = BRIGHT[d.group]!;
			burst(d.x, d.y, 14, 500, [d.color]);
		}
		setState({ phase: 'groupes', message: 'Les groupes sont faits' });
	}

	const stopFrames = animate(canvas, (c, l, h, t, dt) => {
		size = { l, h };
		const e = Math.max(0, t - since);
		const R = Math.min(58, Math.min(l, h) * 0.15);
		if (phase === 'attente' && fingers.size >= minimum() && e > CALM + (reduced ? 600 : COUNTDOWN)) drawLots();
		else if (phase === 'attente' && fingers.size >= minimum() && !reduced) {
			const k = BEATS.findLastIndex((b) => b <= e - CALM);
			if (k > step) {
				step = k;
				vibrate([18, 50, 28]);
			}
		} else if (phase === 'tirage' && winner) {
			let k = Math.max(0, step);
			while (k < order.length - 1 && instants[k + 1]! <= e) k++;
			if (k !== step) {
				step = k;
				order[k]!.glow = 1;
				if (!reduced) tap(k / (order.length - 1));
			}
			if (e >= instants.at(-1)!) reveal();
		} else if (phase === 'tirage') {
			const u = reduced ? 1 : Math.min(1, e / 2200);
			const k = Math.floor((1 - (1 - u) ** 2) * 16);
			if (k !== step) {
				step = k;
				if (!reduced) tap(k / 16);
				for (const d of fingers.values()) d.color = BRIGHT[(d.group + k) % groups()]!;
			}
			if (u === 1 && (reduced || e > 2400)) reveal();
		}

		const ring = (d: { x: number; y: number }, r: number, stroke: number, color: string, share = 1) => {
			c.beginPath();
			c.arc(d.x, d.y, Math.max(0, r), -FULL_TURN / 4, -FULL_TURN / 4 + FULL_TURN * share);
			c.lineWidth = stroke;
			c.lineCap = 'round';
			c.strokeStyle = color;
			c.stroke();
		};
		c.fillStyle = BACKGROUND;
		c.fillRect(0, 0, l, h);
		const pointIn = performance.now() - since;
		const breath = reduced ? 0 : Math.sin(t / 260) * 4;

		if (phase === 'premier' && winner) {
			const q = reduced ? 1 : 1 - (1 - Math.min(1, pointIn / 650)) ** 3;
			disc(c, winner.x, winner.y, q * Math.hypot(l, h) * 1.05, winner.color);
			if (!reduced) {
				c.save();
				c.translate(winner.x, winner.y);
				c.rotate(t / 5000);
				c.globalAlpha = 0.2 * q;
				c.fillStyle = '#fff';
				for (let i = 0; i < 12; i++) {
					c.rotate(FULL_TURN / 12);
					c.beginPath();
					c.moveTo(0, 0);
					c.lineTo(2400 * q, -270 * q);
					c.lineTo(2400 * q, 270 * q);
					c.fill();
				}
				c.restore();
			}
			disc(c, winner.x, winner.y, R * (1.05 + 0.35 * (reduced ? 1 : bounce(pointIn / 700))) + breath, INK);
			disc(c, winner.x, winner.y, R * 0.95 + breath, winner.color);
		} else if (phase === 'groupes') {
			const all = [...fingers.values()];
			const q = reduced ? 1 : Math.min(1, pointIn / 450);
			for (const g of new Set(all.map((d) => d.group))) {
				const members = all.filter((d) => d.group === g);
				const mx = members.reduce((s, d) => s + d.x, 0) / members.length;
				const my = members.reduce((s, d) => s + d.y, 0) / members.length;
				c.lineWidth = 14;
				c.lineCap = 'round';
				c.strokeStyle = `${BRIGHT[g]}99`;
				for (const d of members) {
					c.beginPath();
					c.moveTo(d.x, d.y);
					c.lineTo(d.x + (mx - d.x) * q, d.y + (my - d.y) * q);
					c.stroke();
				}
			}
			c.textAlign = 'center';
			c.textBaseline = 'middle';
			c.font = `700 ${Math.round(R)}px Sansita, 'Trebuchet MS', sans-serif`;
			for (const d of all) {
				disc(c, d.x, d.y, R * (1 + 0.25 * (reduced ? 1 : bounce(pointIn / 700))) + breath, d.color);
				ring(d, R * 1.5 + breath, 6, CREAM);
				c.fillStyle = INK;
				c.fillText(String(d.group + 1), d.x, d.y + 2);
			}
		} else {
			const drawing = phase === 'tirage' && !!winner;
			const countdown = phase === 'attente' && fingers.size >= minimum() ? Math.max(0, Math.min(1, (e - CALM) / (reduced ? 600 : COUNTDOWN))) : 0;
			for (const d of fingers.values()) {
				const age = Math.max(0, t - d.placedAt) / 600;
				if (drawing && order[step] !== d) d.glow *= Math.exp(-dt * 9);
				const glow = drawing ? d.glow : 0;
				const shake = reduced ? 0 : 3 * countdown * countdown;
				const p = { x: d.x + randomBetween(-0.5, 0.5) * shake, y: d.y + randomBetween(-0.5, 0.5) * shake };
				if (!reduced && age < 1.2) {
					c.globalAlpha = 0.8 * (1 - age / 1.2);
					ring(p, R * (1 + age * 1.6), 3, d.color);
				}
				c.globalAlpha = drawing ? 0.3 + 0.7 * glow : 1;
				disc(c, p.x, p.y, R * (reduced ? 1 : bounce(age)) * (1 + 0.28 * glow) + breath / 2, d.color);
				if (countdown) ring(p, R * (1.75 - 0.42 * countdown), 7, CREAM, countdown);
				if (glow > 0.05) ring(p, R * (1.45 + 0.2 * glow), 6 * glow, CREAM);
				c.globalAlpha = 1;
			}
		}
		for (const p of sparks) {
			p.vy += 900 * dt;
			p.vx *= 1 - dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.a += p.s * dt;
			c.save();
			c.translate(p.x, p.y);
			c.rotate(p.a);
			c.fillStyle = p.color;
			c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
			c.restore();
		}
		sparks = sparks.filter((p) => p.y < h + 40);
	});

	const controller = new AbortController();
	const { signal } = controller;
	const pointIn = (e: PointerEvent) => {
		const b = surface.getBoundingClientRect();
		return [e.clientX - b.left, e.clientY - b.top] as const;
	};
	let clicks = 0;
	surface.addEventListener('pointerdown', (e) => {
		const [x, y] = pointIn(e);
		if (e.pointerType !== 'mouse') return putDown(`d${e.pointerId}`, x, y);
		/* With a mouse, each click leaves a finger, and a click on it removes it. */
		const hit = !done() && [...fingers].find(([, d]) => Math.hypot(d.x - x, d.y - y) < 50);
		if (hit) lift(hit[0]);
		else putDown(`s${clicks++}`, x, y);
	}, { signal });
	addEventListener('pointermove', (e) => {
		const d = fingers.get(`d${e.pointerId}`);
		if (d && !done()) [d.x, d.y] = pointIn(e);
	}, { signal });
	addEventListener('pointerup', (e) => lift(`d${e.pointerId}`), { signal });
	addEventListener('pointercancel', (e) => {
		if (done() || !fingers.has(`d${e.pointerId}`)) return;
		restart('Le téléphone a lâché les doigts. Certains, comme l\'iPhone, n\'en suivent que cinq à la fois.');
	}, { signal });
	/* Without this, the browser takes several fingers for a zoom. */
	surface.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false, signal });
	surface.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
	document.addEventListener('visibilitychange', () => document.hidden && !done() && restart(), { signal });

	return {
		restart: () => restart(),
		stop() {
			vibrate(0);
			controller.abort();
			stopFrames();
		}
	};
}
