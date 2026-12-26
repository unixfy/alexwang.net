/** The CMS (Directus): the one place its address is written. No imports here, so any component can use it. */
export const CMS = 'https://cms.alexwang.net';

/**
 * The host of a link without a leading "www.", for showing where a button goes.
 * @param {string | null | undefined} href
 * @returns {string | null} null when it is not a usable URL
 */
export function domain(href) {
	if (!href) return null;
	try {
		return new URL(href).hostname.replace(/^www\./, '') || null;
	} catch {
		return null;
	}
}
