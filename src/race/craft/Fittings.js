import { roundedBox, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { PAT } from './CraftMaterial.js';

// Deck hardware every procedural race boat carries (v1.6 detail pass): navigation lights, the port (red,
// +x) and starboard (green) sidelights near the bow and a white stern light on a short staff, lit lenses
// in chrome housings.

const CHROME = { color: 0xd0d4d8, rough: 0.1, metal: 1, pattern: PAT.chrome };

export function navLights( add, lines, { t = 0.88, inset = 0.07, stern = true, sternT = 0.03, lift = 0.03, xFn = null } = {} ) {

	const z = lines.zAt( t ), y = lines.sheerY( t ) + lift;
	const x = xFn ? xFn( t ) : Math.max( 0.08, lines.sheerX( t ) - inset );
	for ( const s of [ 1, - 1 ] ) {

		add( 'body', roundedBox( 0.07, 0.05, 0.12, 0.015, 2 ).applyMatrix4( mat4( s * x, y + 0.025, z ) ), CHROME );
		add( 'body', sphere( 0.026, 10, 6 ).applyMatrix4( mat4( s * ( x + 0.026 ), y + 0.03, z + 0.02, 0, 0, 0, 0.7, 1, 1.3 ) ), { color: s > 0 ? 0xff1a10 : 0x10ff40, rough: 0.1, pattern: PAT.lamp } );

	}

	if ( stern ) {

		const zs = lines.zAt( sternT ), ys = lines.sheerY( sternT ) + lift;
		const xs = Math.max( 0.1, lines.sheerX( sternT ) - inset - 0.08 );
		add( 'body', cylinder( 0.012, 0.016, 0.22, 8 ).applyMatrix4( mat4( xs, ys + 0.11, zs ) ), CHROME );
		add( 'body', sphere( 0.032, 10, 8 ).applyMatrix4( mat4( xs, ys + 0.24, zs ) ), { color: 0xfff4dd, rough: 0.1, pattern: PAT.lamp } );

	}

}

