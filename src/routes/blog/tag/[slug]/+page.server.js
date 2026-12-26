import { error } from '@sveltejs/kit';
import { archive } from '#lib/blog.js';
import { crumbs } from '#lib/ld.js';

export async function load({ fetch, params, url }) {
	const { found, ...data } = await archive(
		fetch,
		url,
		{ tag: params.slug },
		{
			found: {
				collection: 'tags',
				fields: ['name', 'slug', 'description'],
				filter: { slug: { _eq: params.slug } },
				limit: 1
			}
		}
	);
	if (!found?.length) error(404, 'Tag not found');

	return {
		...data,
		tag: found[0],
		title: `Posts tagged ${found[0].name}${data.page > 1 ? `, page ${data.page}` : ''}`,
		description: found[0].description || `Posts tagged “${found[0].name}”.`,
		ld: [
			crumbs([
				['Home', '/'],
				['Blog', '/blog'],
				[found[0].name, `/blog/tag/${found[0].slug}`]
			])
		]
	};
}
