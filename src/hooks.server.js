import { CMS } from '#lib/url.js';

export async function handle({ event, resolve }) {
	// one address for search engines; a form post is let through, since a 301 would drop its body
	if (event.url.hostname === 'www.alexwang.net' && /^(GET|HEAD)$/.test(event.request.method)) {
		return new Response(null, {
			status: 301,
			headers: { location: `https://alexwang.net${event.url.pathname}${event.url.search}` }
		});
	}

	const response = await resolve(event, {
		filterSerializedResponseHeaders: (key, value) => {
			return key.toLowerCase() === 'content-type';
		},
		// the two text faces are on every page and block its first paint; the icon fonts are not
		preload: ({ type, path }) =>
			type === 'font' ? /archivo|public-sans/.test(path) : type === 'js' || type === 'css'
	});
	// a copy, since some responses' headers can't be changed; the CMS frames pages for its live preview
	const framed = new Response(response.body, response);
	framed.headers.set('content-security-policy', `frame-ancestors 'self' ${CMS}`);
	return framed;
}
