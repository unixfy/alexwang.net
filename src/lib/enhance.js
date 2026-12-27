// Progressive enhancements for CMS-authored HTML. Each works from semantics alone (lists, headings),
// so an editor can rewrite a page freely, and each leaves the content intact if scripts never run.

/**
 * Fold very long lists: keep the first few items and put the rest behind a toggle.
 * @param {HTMLElement} root
 * @param {{ keep?: number, over?: number }} [options] keep = items left visible, over = list length that triggers folding
 */
export function foldLists(root, { keep = 8, over = 12 } = {}) {
	for (const list of root.querySelectorAll('ul, ol')) {
		const items = [...list.children].filter((el) => el.tagName === 'LI');
		if (items.length <= over) continue;

		const extra = /** @type {HTMLElement[]} */ (items.slice(keep));
		extra.forEach((li) => (li.hidden = true));

		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'btn btn-link btn-sm';
		button.setAttribute('aria-expanded', 'false');
		const label = (/** @type {boolean} */ open) =>
			open ? 'Show fewer' : `Show ${extra.length} more`;
		button.textContent = label(false);
		button.addEventListener('click', () => {
			const open = button.getAttribute('aria-expanded') !== 'true';
			extra.forEach((li) => (li.hidden = !open));
			button.setAttribute('aria-expanded', String(open));
			button.textContent = label(open);
		});
		list.after(button);
	}
}

/**
 * Give each code block with lines too long for it a "Wrap" toggle in its corner, and let the
 * keyboard scroll it. The toggle comes and goes as the block's width changes; a wrapped block always
 * keeps it.
 * @param {HTMLElement} root
 * @returns {() => void} stop watching the blocks' widths
 */
export function wrapCode(root) {
	/** @type {(() => void)[]} */
	const updates = [];
	const update = () => updates.forEach((u) => u());
	const watch = new ResizeObserver(update);
	for (const pre of root.querySelectorAll('pre')) {
		const label = document.createElement('label');
		label.innerHTML =
			'<span>Wrap<span class="sr-only"> lines</span></span><input type="checkbox" role="switch" class="toggle toggle-xs toggle-primary">';
		const toggle = /** @type {HTMLInputElement} */ (label.lastElementChild);
		updates.push(() => {
			pre.classList.toggle('wrapped', toggle.checked);
			// measured without the toggle, which adds room at the end of the lines
			label.hidden = !toggle.checked;
			const overflows = pre.scrollWidth > pre.clientWidth;
			label.hidden = !toggle.checked && !overflows;
			pre.tabIndex = overflows ? 0 : -1;
		});
		toggle.addEventListener('change', update);
		const block = document.createElement('div');
		block.className = 'code-block';
		// the block is dark by day too, so the toggle wears the night theme
		block.dataset.theme = 'line-night';
		pre.replaceWith(block);
		block.append(label, pre);
		watch.observe(block);
	}
	update();
	return () => watch.disconnect();
}

/**
 * Make each figure's image a button that enlarges it.
 * @param {HTMLElement} root
 * @param {(img: HTMLImageElement) => void} open
 */
export function enlargeImages(root, open) {
	for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (
		root.querySelectorAll('.post-figure img')
	)) {
		const button = document.createElement('button');
		button.type = 'button';
		button.setAttribute('aria-label', img.alt ? `Enlarge image: ${img.alt}` : 'Enlarge image');
		button.addEventListener('click', () => open(img));
		img.replaceWith(button);
		button.append(img);
	}
}
