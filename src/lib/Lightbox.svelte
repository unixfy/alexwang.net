<script>
	import { tick } from 'svelte';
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
		dialog.showModal();

		// the page's copy shows at once; the CMS's full-size one replaces it when it has loaded
		if (!src.startsWith(CMS)) return;
		const full = new Image();
		full.onload = () => {
			if (shown.src === src) shown.src = full.src;
		};
		full.src = src.replace(/&width=\d+/, '');
	}

	/**
	 * Zoom, keeping the point of the picture at x, y where it is on the screen.
	 * @param {number} to
	 * @param {number} x
	 * @param {number} y
	 */
	async function zoomTo(to, x, y) {
		const before = picture.getBoundingClientRect();
		zoom = Math.min(MAX, Math.max(1, to));
		await tick();
		const after = picture.getBoundingClientRect();
		const scale = after.width / before.width;
		view.scrollLeft += after.left + (x - before.left) * scale - x;
		view.scrollTop += after.top + (y - before.top) * scale - y;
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

	/** @param {MouseEvent} e */
	function onclick(e) {
		if (dragged) return;
		if (e.target !== picture) dialog.close();
		else zoomTo(zoom > 1 ? 1 : 2.5, e.clientX, e.clientY);
	}
</script>

<dialog bind:this={dialog} class="lightbox" aria-label="Enlarged image">
	<div class="flex justify-end gap-1 p-2">
		<button type="button" class="btn btn-ghost btn-square" onclick={() => step(1 / 1.6)}>
			<i class="fa-solid fa-magnifying-glass-minus" aria-hidden="true"></i>
			<span class="sr-only">Zoom out</span>
		</button>
		<button type="button" class="btn btn-ghost btn-square" onclick={() => step(1.6)}>
			<i class="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i>
			<span class="sr-only">Zoom in</span>
		</button>
		<button type="button" class="btn btn-ghost btn-square" onclick={() => dialog.close()}>
			<i class="fa-solid fa-xmark" aria-hidden="true"></i>
			<span class="sr-only">Close</span>
		</button>
	</div>
	<!-- focusable so the arrow keys scroll it; the buttons above do for the keyboard what clicks do here -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		bind:this={view}
		class="view"
		role="region"
		aria-label="Image"
		tabindex="0"
		{onpointerdown}
		{onpointermove}
		{onclick}
	>
		<img
			bind:this={picture}
			src={shown.src || undefined}
			alt={shown.alt}
			draggable="false"
			class:zoomed={zoom > 1}
			style:--ratio={shown.ratio}
			style:--zoom={zoom}
		/>
	</div>
</dialog>

<style>
	/* the page's own ground, because a transparent diagram is drawn to be read on it */
	.lightbox {
		width: 100dvw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		background: var(--color-base-100);
		color: var(--color-base-content);
	}
	.lightbox[open] {
		display: flex;
		flex-direction: column;
	}
	:global(html:has(.lightbox[open])) {
		overflow: hidden;
	}
	.view {
		container-type: size;
		flex: 1;
		display: flex;
		overflow: auto;
		overscroll-behavior: contain;
		/* no double-tap zoom, so a tap zooms at once; pinching still works */
		touch-action: manipulation;
	}
	.view:focus-visible {
		outline-offset: -2px;
	}
	/* at zoom 1 the picture just fits the screen */
	img {
		flex: none;
		width: calc(min(100cqw, 100cqh * var(--ratio)) * var(--zoom));
		max-width: none;
		height: auto;
		aspect-ratio: var(--ratio);
		margin: auto;
		cursor: zoom-in;
	}
	img.zoomed {
		cursor: zoom-out;
	}
</style>
