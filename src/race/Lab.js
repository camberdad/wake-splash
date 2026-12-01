import { Vector3 } from '../engine/index.js';
import { VEHICLES, VEHICLE_ORDER } from './Vehicles.js';
import { buildCraftAsset, CraftVisual } from './craft/CraftFactory.js';
import { createCraftMaterial, createCraftGlass, applyLivery } from './craft/CraftMaterial.js';

// ?lab: every craft afloat in a row off the pier head, for looking at the models with the free camera
// (F toggles it; WASD + mouse). ?lab=hydra puts only that one there, close up.
export async function runLab( app ) {

	const only = app.qs.get( 'lab' );
	const ids = only && VEHICLES[ only ] ? [ only ] : VEHICLE_ORDER;
	const glass = createCraftGlass();
	const out = [];
	let x = 40;
	for ( const id of ids ) {

		const asset = await buildCraftAsset( id );
		const mat = createCraftMaterial( 'lab-' + id );
		applyLivery( mat, { ...( VEHICLES[ id ].livery || {} ), number: 7 + out.length }, asset.livery );
		const v = new CraftVisual( { material: mat, glass, name: 'lab-' + id } );
		v.setAsset( asset );
		// side by side (bows to +x), spaced by beam
		x += Math.max( 3, asset.lines.p.B + 3 );
		v.group.position.set( 60, 0, 40 + x );
		v.group.rotation.y = Math.PI * 0.5;
		app.scene.add( v.group );
		out.push( v );

	}

	// a glassy sea so the static models aren't swamped by the swell, and no menus in the way
	if ( app.ui && app.ui.applyConditions ) app.ui.applyConditions( { wind: 0.6, fetch: 5, swell: 0.0, chop: 0.2, surf: 0.05, whitecaps: 0, clouds: 0.3 }, { panel: false } );
	app.settings.timeOfDay = 15;
	if ( app.game && app.game.menu ) app.game.menu.hide();
	if ( app.game ) app.game.mode = 'lab';
	app.freeCam = true;
	const first = out[ 0 ].group.position;
	app.fly.setPose( new Vector3( first.x + 6, 2.2, first.z - 4 ), Math.PI * 0.85, - 0.12 );
	window.__lab = out;
	// frame( i, dist, angle off the bow, camera height, target height ): look at lab craft i
	window.frame = ( i, dist = 5, ang = 0.7, hgt = 1.4, ty = 0.5 ) => {

		const v = out[ i ], p = v.group.position, a = v.group.rotation.y + ang;
		const cam = new Vector3( p.x + Math.sin( a ) * dist, hgt, p.z + Math.cos( a ) * dist );
		const dx = p.x - cam.x, dz = p.z - cam.z;
		app.fly.setPose( cam, Math.atan2( - dx, - dz ), Math.atan2( ty - hgt, Math.hypot( dx, dz ) ) );

	};

	const hud = document.querySelector( '.ws-hud' );
	if ( hud ) hud.style.display = 'none';
	return out;

}
