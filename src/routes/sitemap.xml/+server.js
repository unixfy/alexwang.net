import getDirectusInstance, { describe } from '#lib/directus.js';
import { readItems } from '@directus/sdk';
import { ORIGIN, asset, visible } from '#lib/blog.js';

/** @param {string} s */
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export async function GET({ fetch }) {
	const directus = getDirectusInstance(fetch);
	/** @param {string} collection @param {object} [query] @returns {Promise<any[]>} */
	const read = (collection, query = {}) =>
		directus
			.request(readItems(collection, { fields: ['slug'], limit: -1, ...query }))
			.catch((/** @type {unknown} */ err) => {
				console.error(`Directus sitemap ${collection} unavailable: ${describe(err)}`);
				return [];
			});

	const published = { status: { _eq: 'published' } };
	const [pages, projects, categories, tags, posts] = await Promise.all([
		read('pages', { fields: ['slug', 'date_updated'], filter: published }),
		read('projects', { fields: ['slug', 'image'], filter: published }),
		read('categories'),
		read('tags'),
		read('posts', {
			fields: ['slug', 'date_published', 'featured_image', 'redirect_url', 'seo_noindex'],
			filter: visible(),
			sort: ['-date_published']
		})
	]);

	/** @type {{ loc: string, lastmod?: string, image?: string | null }[]} */
	const urls = [
		{ loc: '/' },
		{ loc: '/projects' },
		{ loc: '/blog' },
		{ loc: '/links' },
		...pages.map((p) => ({ loc: `/${p.slug}`, lastmod: p.date_updated })),
		...projects.map((p) => ({ loc: `/project/${p.slug}`, image: p.image })),
		...categories.map((c) => ({ loc: `/blog/category/${c.slug}` })),
		...tags.map((t) => ({ loc: `/blog/tag/${t.slug}` })),
		// stubs that point elsewhere and posts asked to stay out of search are left off;
		// a post's date_updated is only the day it was migrated, so it is not used
		...posts
			.filter((p) => !p.redirect_url && !p.seo_noindex)
			.map((p) => ({ loc: `/blog/${p.slug}`, lastmod: p.date_published, image: p.featured_image }))
	];

	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls
	.map(({ loc, lastmod, image }) => {
		const src = asset(image, 1200);
		return (
			`<url><loc>${xml(ORIGIN + loc)}</loc>` +
			(lastmod ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : '') +
			(src ? `<image:image><image:loc>${xml(src)}</image:loc></image:image>` : '') +
			'</url>'
		);
	})
	.join('\n')}
</urlset>`;

	return new Response(body, {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': 'no-cache'
		}
	});
}
