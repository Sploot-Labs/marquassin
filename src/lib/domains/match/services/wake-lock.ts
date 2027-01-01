/** Keeps the screen on while the page is visible. Returns what lets it turn off. */
export function keepScreenOn(): () => void {
	if (!('wakeLock' in navigator)) return () => {};
	let lock: WakeLockSentinel | null = null;
	let done = false;
	const request = async () => {
		if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
		try {
			const obtained = await navigator.wakeLock.request('screen');
			if (done) void obtained.release();
			else lock = obtained;
		} catch {
			/* Low battery or refusal: the match goes on normally. */
		}
	};
	void request();
	document.addEventListener('visibilitychange', request);
	return () => {
		done = true;
		document.removeEventListener('visibilitychange', request);
		void lock?.release();
	};
}
