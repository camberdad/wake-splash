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
		const len = asset.lines.length;
		x += Math.max( 3, asset.lines.p.B + 2.5 );
		v.group.position.set( x, 0, 70 );
		v.group.rotation.y = Math.PI * 0.5;
		app.scene.add( v.group );
		out.push( v );

	}

	app.freeCam = true;
	const first = out[ 0 ].group.position;
	app.fly.setPose( new Vector3( first.x - 4, 2.2, first.z - 7 ), Math.PI * 0.85, - 0.12 );
	window.__lab = out;
	return out;

}
