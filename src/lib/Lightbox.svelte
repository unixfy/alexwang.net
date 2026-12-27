<script>
	import { flushSync, onMount } from 'svelte';
	import { animate } from 'motion';
	import { prefersReducedMotion } from 'svelte/motion';
	import { CMS } from '#lib/url.js';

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

	// 16: the corners an image in a post has
	const slot = () => over(origin.getBoundingClientRect(), 16);

	/**
	 * Fly the landed picture between two poses; without `to`, to where its layout puts it.
	 * @param {ReturnType<typeof over>} from
	 * @param {number} duration
	 */
	function fly(from, duration, to = over(picture.getBoundingClientRect())) {
		if (prefersReducedMotion.current) return;
		flight = animate(
			picture,
			{ transform: [from.transform, to.transform], clipPath: [from.clipPath, to.clipPath] },
			{ duration, ease: [0.16, 1, 0.3, 1] }
		);
	}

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
		fly(slot(), 0.6);
		// the picture has left the page, which shows through behind it
		origin.style.visibility = 'hidden';
	}

	/** Send the picture back to its place in the page, then close. */
	async function shut() {
		if (leaving) return;
		leaving = true;
		fly(over(land()), 0.4, slot());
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
	 * Zoom, keeping the point of the picture seen at x, y in place. A pinch passes where its fingers
	 * have moved to: the point goes there at once, where anything else glides.
	 * @param {number} to
	 * @param {number} x
	 * @param {number} y
	 * @param {{ x: number, y: number }} [held]
	 */
	function zoomTo(to, x, y, held) {
		if (leaving) return;
		const before = land();
		zoom = Math.min(8, Math.max(1, to));
		flushSync();
		const after = picture.getBoundingClientRect();
		const scale = after.width / before.width;
		view.scrollLeft += after.left + (x - before.left) * scale - (held?.x ?? x);
		view.scrollTop += after.top + (y - before.top) * scale - (held?.y ?? y);
		if (!held) fly(over(before), 0.5);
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
		/** @param {TouchEvent} e */
		const touch = (e) => {
			if (e.touches.length !== 2) return;
			e.preventDefault();
			// lifting the fingers is not a tap
			dragged = true;
			const [a, b] = e.touches;
			const now = {
				x: (a.clientX + b.clientX) / 2,
				y: (a.clientY + b.clientY) / 2,
				apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
			};
			if (e.type === 'touchmove') zoomTo((zoom * now.apart) / last.apart, last.x, last.y, now);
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
				zoomTo(zoom * Math.exp(-e.deltaY / 100), e.x, e.y, e);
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

	const controls = [
		{ icon: 'fa-magnifying-glass-minus', label: 'Zoom out', onclick: () => step(1 / 1.6) },
		{ icon: 'fa-magnifying-glass-plus', label: 'Zoom in', onclick: () => step(1.6) },
		{ icon: 'fa-xmark', label: 'Close', onclick: shut }
	];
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
		{#each controls as { icon, label, onclick }, i}
			<button type="button" class="btn btn-square group" aria-label={label} style:--i={i} {onclick}>
				<i
					class="fa-solid {icon} transition-transform group-hover:scale-120 motion-reduce:transition-none"
					aria-hidden="true"
				></i>
			</button>
		{/each}
	</div>
</dialog>

<style>
	.lightbox {
		width: 100dvw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		/* one finger scrolls; the browser's own pinch and double-tap zoom would enlarge the page */
		touch-action: pan-x pan-y;
		background: none;
		color: var(--color-base-content);
	}
	/* the page stays in sight behind the picture, dimmed and out of focus */
	.lightbox::backdrop {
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
		transition-delay: calc(0.12s + var(--i) * 0.06s);
	}
	@starting-style {
		.lightbox[open]::backdrop,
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
	.leaving::backdrop,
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
		}
	}
</style>
