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
 * Give each code block with lines too long for it a "Wrap lines" toggle, and let the keyboard scroll
 * it. The toggle comes and goes as the block's width changes; a wrapped block always keeps it.
 * @param {HTMLElement} root
 * @returns {() => void} stop watching the blocks' widths
 */
export function wrapCode(root) {
	/** @type {(() => void)[]} */
	const updates = [];
	const update = () => updates.forEach((u) => u());
	const watch = new ResizeObserver(update);
	for (const pre of root.querySelectorAll('pre')) {
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = 'Wrap lines';
		updates.push(() => {
			const wrapped = pre.classList.contains('wrapped');
			const overflows = pre.scrollWidth > pre.clientWidth;
			button.className = `code-wrap btn btn-sm ${wrapped ? 'btn-primary' : 'btn-outline'}`;
			button.setAttribute('aria-pressed', String(wrapped));
			button.hidden = !wrapped && !overflows;
			pre.tabIndex = overflows ? 0 : -1;
		});
		button.addEventListener('click', () => {
			pre.classList.toggle('wrapped');
			update();
		});
		pre.before(button);
		watch.observe(pre);
	}
	update();
	return () => watch.disconnect();
}
