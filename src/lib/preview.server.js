import { readItems, staticToken } from '@directus/sdk';
import { error } from '@sveltejs/kit';
import { DIRECTUS_COMMENTS_TOKEN, PREVIEW_SECRET } from '$app/env/private';
import getDirectusInstance from '#lib/directus.js';

/**
 * The item Directus's Live Preview is showing, drafts and saved versions included, read as the site's
 * service account. The preview URL set on a collection in Directus is the page's own address plus
 * `?preview={{id}}&version={{$version}}&secret=<PREVIEW_SECRET>`; the account's token stays here.
 * @param {{ fetch: typeof globalThis.fetch, url: URL, setHeaders: (headers: Record<string, string>) => void }} event
 * @param {string} collection
 * @param {string[]} fields
 * @returns {Promise<any>} null when the request is not a preview
 */
export async function previewed({ fetch, url, setHeaders }, collection, fields) {
	const id = url.searchParams.get('preview');
	if (id === null) return null;
	if (
		!PREVIEW_SECRET ||
		!DIRECTUS_COMMENTS_TOKEN ||
		url.searchParams.get('secret') !== PREVIEW_SECRET
	)
		error(403, 'Preview not allowed');

	// unpublished words, at an address that carries a secret: neither may be kept or passed on
	setHeaders({ 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' });

	const directus = getDirectusInstance(fetch).with(staticToken(DIRECTUS_COMMENTS_TOKEN));
	const read = (/** @type {{ version?: string }} */ query) =>
		directus.request(
			readItems(/** @type {any} */ (collection), {
				fields: /** @type {any} */ (fields),
				filter: /** @type {any} */ ({ id: { _eq: id } }),
				limit: 1,
				...query
			})
		);

	// a list read, because it returns the version merged into the whole item; it is empty when the item
	// has nothing saved in that version, and the published item is then what there is to see
	const version = url.searchParams.get('version');
	const saved = version && !['main', 'published'].includes(version) ? await read({ version }) : [];
	const item = saved[0] ?? (await read({}))[0];
	if (!item) error(404, 'Nothing to preview');
	return item;
}
