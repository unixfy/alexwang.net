<script>
	import { flushSync, onMount } from 'svelte';
	import { animate } from 'motion';
	import { prefersReducedMotion } from 'svelte/motion';
	import { CMS } from '#lib/url.js';

	const MAX = 8;

	/** @type {HTMLDialogElement} */
	let dialog;
	/** @type {HTMLElement} */
	let view;
	/** @type {HTMLImageElement} */
	let picture;
	let shown = $state({ src: '', alt: '', ratio: 1 });
	let zoom = $state(1);
	let leaving = $state(false);
	/** The page's own copy, whose place the picture leaves and returns to. @type {HTMLImageElement} */
	let origin;
	/** @type {ReturnType<typeof animate> | undefined} */
	let flight;

	/** Stop the picture where its layout puts it; returns where it was seen until now. */
	function land() {
		const seen = picture.getBoundingClientRect();
		flight?.stop();
		picture.removeAttribute('style');
		return seen;
	}

	/**
	 * The picture drawn over another place on the screen, cropped to it as object-fit: cover does.
	 * @param {DOMRect} place
	 * @param {number} [radius]
	 */
	function over(place, radius = 0) {
		const box = picture.getBoundingClientRect();
		const scale = Math.max(place.width / box.width, place.height / box.height);
		const x = place.left + place.width / 2 - box.left - box.width / 2;
		const y = place.top + place.height / 2 - box.top - box.height / 2;
		const cropX = (box.width - place.width / scale) / 2;
		const cropY = (box.height - place.height / scale) / 2;
		return {
			transform: `translate(${x}px, ${y}px) scale(${scale})`,
			clipPath: `inset(${cropY}px ${cropX}px round ${radius / scale}px)`
		};
	}

	const originRadius = () => parseFloat(getComputedStyle(origin).borderRadius) || 0;

	/**
	 * Fly the landed picture between two poses.
	 * @param {ReturnType<typeof over>} from
	 * @param {ReturnType<typeof over>} to
	 * @param {number} duration
	 */
	function fly(from, to, duration) {
		flight = animate(
			picture,
			{ transform: [from.transform, to.transform], clipPath: [from.clipPath, to.clipPath] },
			{ duration, ease: [0.16, 1, 0.3, 1] }
		);
	}

	const home = () => over(picture.getBoundingClientRect());

	/**
	 * Show an image from the page over the whole screen.
	 * @param {HTMLImageElement} img
	 */
	export function open(img) {
		// not loaded, or broken: there is nothing to enlarge
		if (!img.naturalWidth) return;
		const { src, alt } = img;
		shown = { src, alt, ratio: img.naturalWidth / img.naturalHeight };
		zoom = 1;
		origin = img;
		dialog.showModal();

		// the page's copy shows at once; the CMS's full-size one replaces it when it has loaded
		if (src.startsWith(CMS)) {
			const full = new Image();
			full.onload = () => {
				if (shown.src === src) shown.src = full.src;
			};
			full.src = src.replace(/&width=\d+/, '');
		}

		flushSync();
		land();
		if (prefersReducedMotion.current)
			flight = animate(picture, { opacity: [0, 1] }, { duration: 0.2 });
		else fly(over(origin.getBoundingClientRect(), originRadius()), home(), 0.6);
		// the picture has left the page, which shows through behind it
		origin.style.visibility = 'hidden';
	}

	/** Send the picture back to its place in the page, then close. */
	async function shut() {
		if (leaving) return;
		leaving = true;
		const seen = land();
		if (prefersReducedMotion.current)
			flight = animate(picture, { opacity: [1, 0] }, { duration: 0.15 });
		else fly(over(seen), over(origin.getBoundingClientRect(), originRadius()), 0.4);
		await flight?.finished;
		dialog.close();
	}

	// also reached without shut(): a browser may close a dialog itself on a second Escape
	function onclose() {
		land();
		leaving = false;
		origin.style.visibility = '';
	}

	/**
	 * Zoom at once, moving the point of the picture seen at x, y to toX, toY.
	 * @param {number} to
	 * @param {number} x
	 * @param {number} y
	 * @returns {DOMRect} where the picture was seen until now
	 */
	function zoomAt(to, x, y, toX = x, toY = y) {
		const before = land();
		zoom = Math.min(MAX, Math.max(1, to));
		flushSync();
		const after = picture.getBoundingClientRect();
		const scale = after.width / before.width;
		view.scrollLeft += after.left + (x - before.left) * scale - toX;
		view.scrollTop += after.top + (y - before.top) * scale - toY;
		return before;
	}

	/**
	 * Zoom, gliding there.
	 * @param {number} to
	 * @param {number} x
	 * @param {number} y
	 */
	function zoomTo(to, x, y) {
		if (leaving) return;
		const before = zoomAt(to, x, y);
		if (!prefersReducedMotion.current) fly(over(before), home(), 0.5);
	}

	/** @param {number} factor */
	function step(factor) {
		const { left, top, width, height } = view.getBoundingClientRect();
		zoomTo(zoom * factor, left + width / 2, top + height / 2);
	}

	// a mouse drags the picture around; touch and trackpads scroll it natively
	let from = { x: 0, y: 0, left: 0, top: 0 };
	let dragged = false;

	/** @param {PointerEvent} e */
	function onpointerdown(e) {
		dragged = false;
		from = { x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop };
	}

	/** @param {PointerEvent} e */
	function onpointermove(e) {
		if (e.pointerType !== 'mouse' || e.buttons !== 1) return;
		const dx = e.clientX - from.x;
		const dy = e.clientY - from.y;
		// a hand is never quite still during a click
		dragged ||= Math.hypot(dx, dy) > 4;
		if (dragged) view.scrollTo(from.left - dx, from.top - dy);
	}

	// Pinching zooms the picture, not the page. The listeners are added by hand because Svelte's own
	// touch listeners are passive, and a passive one cannot stop the browser's zoom.
	onMount(() => {
		let last = { x: 0, y: 0, apart: 1 };
		const fingers = (/** @type {TouchEvent} */ { touches: [a, b] }) => ({
			x: (a.clientX + b.clientX) / 2,
			y: (a.clientY + b.clientY) / 2,
			apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
		});
		/** @param {TouchEvent} e */
		const touch = (e) => {
			if (e.touches.length !== 2) return;
			e.preventDefault();
			const now = fingers(e);
			if (e.type === 'touchmove' && !leaving) {
				// lifting the fingers is not a tap
				dragged = true;
				zoomAt((zoom * now.apart) / last.apart, last.x, last.y, now.x, now.y);
			}
			last = now;
		};
		view.addEventListener('touchstart', touch, { passive: false });
		view.addEventListener('touchmove', touch, { passive: false });
		// a pinch on a trackpad arrives as a wheel turned with Ctrl held
		view.addEventListener(
			'wheel',
			(e) => {
				if (!e.ctrlKey) return;
				e.preventDefault();
				if (!leaving) zoomAt(zoom * Math.exp(-e.deltaY / 100), e.clientX, e.clientY);
			},
			{ passive: false }
		);
	});

	/** @param {MouseEvent} e */
	function onclick(e) {
		if (dragged) return;
		if (e.target !== picture) shut();
		else zoomTo(zoom > 1 ? 1 : 2.5, e.clientX, e.clientY);
	}
</script>

<dialog
	bind:this={dialog}
	class="lightbox"
	class:leaving
	aria-label="Enlarged image"
	oncancel={(e) => {
		e.preventDefault();
		shut();
	}}
	{onclose}
>
	<!-- first, and focusable, so the arrow keys scroll it from the start; the buttons below do for the keyboard what clicks do here -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		bind:this={view}
		class="view"
		class:zoomed={zoom > 1}
		role="region"
		aria-label="Image"
		tabindex="0"
		{onpointerdown}
		{onpointermove}
		{onclick}
	>
		<!-- the frame holds the scrolling area still while the picture in it flies -->
		<div class="frame" style:--ratio={shown.ratio} style:--zoom={zoom}>
			<img bind:this={picture} src={shown.src || undefined} alt={shown.alt} draggable="false" />
		</div>
	</div>
	<div class="controls">
		<button type="button" class="btn btn-square group" onclick={() => step(1 / 1.6)}>
			<i
				class="fa-solid fa-magnifying-glass-minus transition-transform group-hover:scale-85 motion-reduce:transition-none"
				aria-hidden="true"
			></i>
			<span class="sr-only">Zoom out</span>
		</button>
		<button type="button" class="btn btn-square group" onclick={() => step(1.6)}>
			<i
				class="fa-solid fa-magnifying-glass-plus transition-transform group-hover:scale-120 motion-reduce:transition-none"
				aria-hidden="true"
			></i>
			<span class="sr-only">Zoom in</span>
		</button>
		<button type="button" class="btn btn-square group" onclick={shut}>
			<i
				class="fa-solid fa-xmark transition-transform group-hover:rotate-90 motion-reduce:transition-none"
				aria-hidden="true"
			></i>
			<span class="sr-only">Close</span>
		</button>
	</div>
</dialog>

<style>
	.lightbox {
		width: 100dvw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		overflow: hidden;
		/* one finger scrolls; the browser's own pinch and double-tap zoom would enlarge the page */
		touch-action: pan-x pan-y;
		background: none;
		color: var(--color-base-content);
	}
	.lightbox::backdrop {
		background: none;
	}
	/* the page stays in sight behind the picture, dimmed and out of focus */
	.lightbox::before {
		content: '';
		position: absolute;
		inset: 0;
		background: color-mix(in oklch, var(--color-base-100) 40%, transparent);
		backdrop-filter: blur(6px);
		transition: opacity 0.45s ease-out;
	}
	/* the page behind must not move, nor widen into its scrollbar's room */
	:global(html:has(.lightbox[open])) {
		overflow: hidden;
		scrollbar-gutter: stable;
	}
	.view {
		container-type: size;
		position: absolute;
		inset: 0;
		display: flex;
		padding: 4.5rem clamp(0.5rem, 2vw, 2rem) 1.5rem;
		overflow: hidden;
		overscroll-behavior: contain;
	}
	.view.zoomed {
		overflow: auto;
	}
	.view:focus-visible {
		outline-offset: -2px;
	}
	/* at zoom 1 the picture just fits the screen */
	.frame {
		flex: none;
		width: calc(min(100cqw, 100cqh * var(--ratio)) * var(--zoom));
		aspect-ratio: var(--ratio);
		margin: auto;
	}
	img {
		width: 100%;
		height: 100%;
		max-width: none;
		border-radius: 0.5rem;
		/* the page's own ground, because a transparent diagram is drawn to be read on it */
		background: var(--color-base-100);
		cursor: zoom-in;
	}
	.zoomed img {
		cursor: zoom-out;
	}
	.controls {
		position: absolute;
		top: 1rem;
		right: 1rem;
		display: flex;
		gap: 0.5rem;
	}
	/* the controls drop in one after another once the picture is on its way, and leave together */
	.controls button {
		transition:
			opacity 0.3s ease-out,
			translate 0.5s cubic-bezier(0.16, 1, 0.3, 1);
	}
	.controls button:nth-child(1) {
		transition-delay: 0.12s;
	}
	.controls button:nth-child(2) {
		transition-delay: 0.18s;
	}
	.controls button:nth-child(3) {
		transition-delay: 0.24s;
	}
	@starting-style {
		.lightbox[open]::before,
		.lightbox[open] .controls button {
			opacity: 0;
		}
		.lightbox[open] .controls button {
			translate: 0 -1.5rem;
		}
	}
	.leaving {
		pointer-events: none;
	}
	.leaving .view {
		outline: none;
	}
	.leaving::before,
	.leaving .controls button {
		opacity: 0;
		transition-duration: 0.3s;
		transition-delay: 0s;
	}
	.leaving .controls button {
		translate: 0 -1.5rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.controls button {
			translate: none !important;
			transition: opacity 0.15s ease-out;
			transition-delay: 0s !important;
		}
		.lightbox::before {
			transition-duration: 0.15s;
		}
	}
</style>
