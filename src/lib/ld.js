import { ORIGIN } from '#lib/blog.js';

/** The site's author, one entity (by its @id) wherever structured data names them. */
export const PERSON = {
	'@type': 'Person',
	'@id': `${ORIGIN}/#person`,
	name: 'Alex Wang',
	url: ORIGIN
};

/**
 * Where a page sits in the site, for search results.
 * @param {[name: string, path: string][]} trail from the home page to the page itself
 */
export const crumbs = (trail) => ({
	'@type': 'BreadcrumbList',
	itemListElement: trail.map(([name, path], i) => ({
		'@type': 'ListItem',
		position: i + 1,
		name,
		item: ORIGIN + path
	}))
});
