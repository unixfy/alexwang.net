import { collections } from '#lib/cms.js';
import { excerpt } from '#lib/excerpt.js';
import { previewed } from '#lib/preview.server.js';
import { error } from '@sveltejs/kit';

const FIELDS = ['title', 'subtitle', 'content_html', 'slug', 'date_updated'];

export async function load({ fetch, params, url, setHeaders }) {
	const preview = await previewed({ fetch, url, setHeaders }, 'pages', FIELDS);
	const { page: found, all } = await collections(fetch, {
		page: {
			collection: 'pages',
			fields: FIELDS,
			filter: { slug: { _eq: params.slug } },
			limit: 1,
			required: true
		},
		// only used to offer a "next stop"; the page works without it
		all: { collection: 'pages', fields: ['slug', 'title'], sort: 'title', limit: -1 }
	});

	const page = preview ?? found[0];
	if (!page) {
		error(404, 'Page not found in CMS');
	}

	const at = all.findIndex((p) => p.slug === page.slug);
	const next = all.length > 1 && at >= 0 ? all[(at + 1) % all.length] : null;

	return {
		page,
		next,
		title: page.title,
		description: excerpt(page.subtitle || page.content_html, 160),
		robots: preview ? 'noindex' : undefined
	};
}
