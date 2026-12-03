import { Group, Mesh } from '../engine/index.js';
import { Color } from '../engine/math/index.js';
import { LAYERS } from '../engine/render/SceneRenderer.js';
import { GeoKit, box, cylinder, sphere, mat4 } from '../world/boat/GeoKit.js';
import { createCraftMaterial, applyLivery, PAT } from './craft/CraftMaterial.js';
import { glowMaterial } from './CourseView.js';
import { VEHICLES, MPH } from './Vehicles.js';

// Package deliveries: an optional side job for extra cash, in free ride. Nothing in the career needs
// them (no event, region, rank or sponsor waits on a delivery); they pay, and count on your stats.
//
// Docks round the island (DOCKS) each have a floating pontoon with crates and a lamp, marked by a blue
// beam. Pull up slowly at one (inside DOCK_R metres, under DOCK_V m/s) and it offers three jobs (keys 1
// 2 3, or click): a cargo to another dock, its size in parcel slots (your craft's `cargo` must fit
// it), the pay and the time allowed. Take one and the destination's beam turns green; the HUD points
// the way with the distance and the clock. Deliver inside the time for a bonus of up to half the pay
// again (the faster, the more); late, the pay shrinks (to 30% at twice the time). Fragile cargo takes
// knocks: hard landings and slamming into waves cost it condition (less on a tough hull) and the pay
// follows the condition; smash it to nothing and the job is lost. Abandon a job from the pause menu.

export const DOCKS = [
	{ id: 'harbour', name: 'Harbour Pier', x: 72, z: 52 },
	{ id: 'eastpoint', name: 'East Point Jetty', x: 318, z: 314 },
	{ id: 'smugglers', name: 'Smugglers’ Cove', x: - 265, z: 303 },
	{ id: 'westcliffs', name: 'West Cliffs Landing', x: - 438, z: 0 },
	{ id: 'boathouse', name: 'Cliffside Boathouse', x: 476, z: - 100 },
	{ id: 'capelight', name: 'Cape Light Landing', x: 613, z: - 568 },
	{ id: 'northwest', name: 'Northwest Cove', x: - 527, z: - 727 },
	{ id: 'fishdock', name: 'North Shore Fish Dock', x: 150, z: - 886 },
	{ id: 'platform', name: 'Blue Water Platform', x: 0, z: 820 },
];
export const DOCK_BY_ID = Object.fromEntries( DOCKS.map( ( d ) => [ d.id, d ] ) );

// rate: pay per km against the mail's; urgent: a tighter clock; fragile: knocks cost condition
export const CARGO = [
	{ id: 'mail', name: 'Mail bags', size: 1, rate: 1.0 },
	{ id: 'medical', name: 'Medical supplies', size: 1, rate: 1.7, urgent: true },
	{ id: 'parts', name: 'Engine parts', size: 2, rate: 1.15 },
	{ id: 'glass', name: 'Crates of glassware', size: 2, rate: 1.6, fragile: true },
	{ id: 'lobster', name: 'Live lobsters', size: 3, rate: 1.4, urgent: true },
	{ id: 'electronics', name: 'Electronics', size: 2, rate: 1.9, fragile: true },
	{ id: 'drums', name: 'Fuel drums', size: 4, rate: 1.3 },
	{ id: 'furniture', name: 'Furniture', size: 5, rate: 1.35, fragile: true },
	{ id: 'ice', name: 'Ice for the fish dock', size: 6, rate: 1.25, urgent: true },
];

export const DOCK_R = 24; // m: the dock's zone
export const DOCK_V = 5; // m/s: slow enough to load / unload
const PAY_KM = 950; // $ per km of the straight-line distance (the way round the coast is longer)
const ROUTE = 1.4; // the water route against the straight line

// the job's pay before the clock and condition: distance, cargo rate, size
export function jobBase( dist, cargo ) {

	return Math.round( ( 400 + dist / 1000 * PAY_KM * cargo.rate * ( 1 + 0.35 * ( cargo.size - 1 ) ) ) / 50 ) * 50;

}

// time allowed (s): the route at 36 mph (urgent: 50 mph) and half a minute to get going
export function jobLimit( dist, cargo ) {

	const v = ( cargo.urgent ? 50 : 36 ) * MPH;
	return Math.round( dist * ROUTE / v + 30 );

}

// the pay on arrival after t seconds with the cargo at condition cond (0..1)
export function jobPay( job, t, cond = 1 ) {

	let k;
	if ( t <= job.limit ) k = 1 + 0.5 * Math.max( 0, Math.min( 1, ( job.limit - t ) / ( job.limit * 0.4 ) ) );
	else k = Math.max( 0.3, 1 - ( t - job.limit ) / job.limit );
	if ( job.fragile ) k *= Math.max( 0, cond );
	return { pay: Math.round( job.base * k / 10 ) * 10, onTime: t <= job.limit, k };

}

// three jobs from dock `from` (rnd: a random source in 0..1)
export function makeOffers( from, rnd = Math.random ) {

	const here = DOCK_BY_ID[ from ];
	const others = DOCKS.filter( ( d ) => d.id !== from );
	const out = [];
	const used = new Set();
	for ( let i = 0; i < 3; i ++ ) {

		let to;
		do to = others[ Math.floor( rnd() * others.length ) ]; while ( used.has( to.id ) && used.size < others.length );
		used.add( to.id );
		// the first offer always small enough for any craft
		const pool = i === 0 ? CARGO.filter( ( c ) => c.size === 1 ) : CARGO;
		const cargo = pool[ Math.floor( rnd() * pool.length ) ];
		const dist = Math.hypot( to.x - here.x, to.z - here.z );
		out.push( { from, to: to.id, cargo: cargo.id, name: cargo.name, size: cargo.size, fragile: !! cargo.fragile, urgent: !! cargo.urgent, dist, base: jobBase( dist, cargo ), limit: jobLimit( dist, cargo ) } );

	}

	return out;

}

// ---------------------------------------------------------------- the docks in the scene

function dockGeometry() {

	const k = new GeoKit();
	const L = 12, W = 3.6;
	// the pontoon deck: weathered planks on black floats, bumpers along the outer edge
	for ( let i = 0; i < 18; i ++ ) k.add( 'd', box( W, 0.08, L / 18 - 0.03 ).applyMatrix4( mat4( 0, 0.42, - L / 2 + ( i + 0.5 ) * L / 18 ) ), { color: 0x9a7b56, rough: 0.8 } );
	for ( const x of [ - W / 2 + 0.5, W / 2 - 0.5 ] ) k.add( 'd', box( 0.9, 0.5, L - 0.2 ).applyMatrix4( mat4( x, 0.12, 0 ) ), { color: 0x16181b, rough: 0.7 } );
	for ( let z = - L / 2 + 1.5; z < L / 2; z += 3 ) k.add( 'd', cylinder( 0.25, 0.25, 0.9, 12 ).applyMatrix4( mat4( W / 2 + 0.12, 0.35, z, 0, 0, Math.PI / 2 ) ), { color: 0xf4f5f6, rough: 0.5, pattern: PAT.inflatable } );
	// piles at the corners
	for ( const x of [ - W / 2 - 0.2, W / 2 + 0.3 ] ) for ( const z of [ - L / 2 + 0.3, L / 2 - 0.3 ] ) k.add( 'd', cylinder( 0.16, 0.18, 4.2, 10 ).applyMatrix4( mat4( x, 0.6, z ) ), { color: 0x5a4632, rough: 0.9 } );
	// stacked parcels and crates
	const crates = [ [ - 0.8, 0, - 3.5, 0.9, 0xd9a441 ], [ - 0.8, 0.9, - 3.4, 0.8, 0xb8432a ], [ 0.2, 0, - 3.8, 0.8, 0x6a7a3a ], [ - 0.6, 0, 3.6, 1.0, 0xd9a441 ], [ 0.4, 0, 3.2, 0.7, 0xf4f5f6 ] ];
	for ( const [ x, y, z, s, c ] of crates ) {

		k.add( 'd', box( s, s * 0.8, s ).applyMatrix4( mat4( x, 0.46 + y * 0.8 + s * 0.4, z ) ), { color: c, rough: 0.6 } );
		k.add( 'd', box( s + 0.02, 0.06, 0.1 ).applyMatrix4( mat4( x, 0.46 + y * 0.8 + s * 0.8, z ) ), { color: 0x16181b, rough: 0.7 } );

	}

	// a lamp post and its lamp, a sign board
	k.add( 'd', cylinder( 0.06, 0.08, 3.6, 10 ).applyMatrix4( mat4( - W / 2 + 0.3, 2.26, 0 ) ), { color: 0x2a2c2e, rough: 0.4, metal: 0.8 } );
	k.add( 'd', sphere( 0.2, 12, 8 ).applyMatrix4( mat4( - W / 2 + 0.3, 4.15, 0 ) ), { color: 0xffe6b0, rough: 0.1, pattern: PAT.lamp } );
	k.add( 'd', box( 0.08, 1.0, 2.6 ).applyMatrix4( mat4( - W / 2 + 0.3, 3.1, 0 ) ), { color: 0x1a5fb4, rough: 0.5 } );
	k.add( 'd', box( 0.1, 0.12, 2.0 ).applyMatrix4( mat4( - W / 2 + 0.3, 3.15, 0 ) ), { color: 0xf4f5f6, rough: 0.5 } );
	return k.merged( 'd' );

}

const BEAM_H = 60;

class DeliveryView {

	constructor( scene ) {

		this.group = new Group();
		this.group.name = 'deliveries';
		scene.add( this.group );
		this.material = createCraftMaterial( 'docks' );
		applyLivery( this.material, { style: 0, gloss: 0.4, number: 0 } );
		const geo = dockGeometry();
		const beamGeo = cylinder( 1.4, 1.4, 1, 16, 1, true ).applyMatrix4( mat4( 0, 0.5, 0 ) );
		this.mBlue = glowMaterial( 'beam', new Color( 0x3da0ff ).multiplyScalar( 10 ) );
		this.mGreen = glowMaterial( 'beam', new Color( 0x3dff8a ).multiplyScalar( 16 ) );
		this.mBlue.set( 'amp', 0.45 );
		this.mGreen.set( 'amp', 0.85 );
		this.docks = DOCKS.map( ( d, i ) => {

			const m = new Mesh( geo, this.material );
			m.name = 'dock-' + d.id;
			m.castShadow = m.receiveShadow = true;
			// the long side faces the open water (away from the island's middle)
			m.rotation.y = Math.atan2( d.x, d.z + 200 ) + Math.PI / 2;
			m.position.set( d.x, 0, d.z );
			const beam = new Mesh( beamGeo, this.mBlue );
			beam.position.set( d.x, 0.5, d.z );
			beam.scale.set( 1, BEAM_H, 1 );
			beam.frustumCulled = false;
			beam.layers.set( LAYERS.TRANSPARENT );
			this.group.add( m, beam );
			return { d, m, beam, phase: i * 1.7 };

		} );
		this.setVisible( false );

	}

	setVisible( on ) {

		this.group.visible = on;

	}

	// target: the destination dock id (green, the rest dimmed off), or null (all blue)
	update( t, target ) {

		for ( const o of this.docks ) {

			o.m.position.y = Math.sin( t * 0.9 + o.phase ) * 0.06;
			const isT = target === o.d.id;
			o.beam.visible = ! target || isT;
			o.beam.material = isT ? this.mGreen : this.mBlue;
			o.beam.scale.y = isT ? BEAM_H * 1.6 : BEAM_H;

		}

	}

}

// ---------------------------------------------------------------- the side job in play

export class Deliveries {

	constructor( game ) {

		this.game = game;
		this.view = null;
		this.job = null; // { ...offer, t, cond, hits }
		this.offers = null;
		this.offerDock = null;
		this.atDock = null;
		this.time = 0;
		this.last = null; // the last delivery's result for the HUD ( { ok, pay, ... } )
		this._lastT = 0;
		this._cool = 0;

	}

	get active() {

		// free ride in a craft of yours (not a dealership test ride)
		return this.game.mode === 'free' && ! this.game._preview;

	}

	cargoSlots() {

		const def = VEHICLES[ this.game._craftId ];
		return def ? def.cargo ?? 1 : 1;

	}

	// take an offer (index into this.offers, or an offer object: the side jobs menu)
	accept( which ) {

		const o = typeof which === 'number' ? this.offers && this.offers[ which ] : which;
		if ( ! o || this.job ) return false;
		const slots = this.cargoSlots();
		if ( o.size > slots ) {

			this.game.toast( `Too big: ${ o.name } needs ${ o.size } cargo slots, this craft has ${ slots }`, 2600 );
			return false;

		}

		this.job = { ...o, t: 0, cond: 1, hits: 0 };
		this.offers = null;
		this.game.toast( `Loaded: ${ o.name } for ${ DOCK_BY_ID[ o.to ].name } · ${ fmtTime( o.limit ) } · follow the green beam`, 3600 );
		return true;

	}

	abandon() {

		if ( ! this.job ) return;
		const km = 0;
		this.game.state.recordDelivery( { ok: false, km } );
		this.game.toast( `Delivery abandoned: ${ this.job.name }`, 2400 );
		this.job = null;

	}

	// a knock: a landing (s 0..1+) or a slam into a wave
	knock( s ) {

		const j = this.job;
		if ( ! j || ! j.fragile || s < 0.25 ) return;
		const def = VEHICLES[ this.game._craftId ];
		const loss = ( s - 0.2 ) * 0.22 / ( def ? def.tough || 1 : 1 );
		j.cond = Math.max( 0, j.cond - loss );
		j.hits ++;
		if ( j.cond <= 0.05 ) {

			this.game.state.recordDelivery( { ok: false, km: 0 } );
			this.last = { ok: false, name: j.name, why: 'smashed' };
			this.game.toast( `The ${ j.name.toLowerCase() } are smashed: delivery lost`, 3200 );
			this.job = null;

		} else if ( loss > 0.04 ) this.game.toast( `Careful: fragile cargo ${ Math.round( j.cond * 100 ) }%`, 1400 );

	}

	update( dt ) {

		const g = this.game, b = g.app.boatCtl;
		const on = this.active;
		if ( ! this.view && on ) this.view = new DeliveryView( g.app.scene );
		if ( this.view ) this.view.setVisible( on );
		if ( ! on ) {

			this.atDock = null;
			this.offers = null;
			return;

		}

		this.time += dt;
		this.view.update( this.time, this.job ? this.job.to : null );
		if ( g.paused ) return;
		const x = b.position.x, z = b.position.z;
		let near = null;
		for ( const d of DOCKS ) if ( Math.hypot( d.x - x, d.z - z ) < DOCK_R ) near = d;
		this.atDock = near;
		const slow = b.speed < DOCK_V;
		const j = this.job;
		if ( j ) {

			j.t += dt;
			if ( near && near.id === j.to && slow ) this._deliver();

		} else if ( near && slow ) {

			if ( this.offerDock !== near.id || ! this.offers ) {

				this.offers = makeOffers( near.id );
				this.offerDock = near.id;

			}

		} else if ( ! near ) {

			this.offers = null;
			this.offerDock = null;

		}

		// the job keys
		const c = g.ctl || {};
		if ( this.offers && ! this.job && c.job >= 0 ) this.accept( c.job );

	}

	_deliver() {

		const j = this.job;
		const r = jobPay( j, j.t, j.cond );
		const km = j.dist * ROUTE / 1000;
		this.game.state.recordDelivery( { ok: true, pay: r.pay, km } );
		this.last = { ok: true, name: j.name, to: DOCK_BY_ID[ j.to ].name, pay: r.pay, onTime: r.onTime, t: j.t, limit: j.limit, cond: j.cond, fragile: j.fragile };
		this.game.toast( `Delivered to ${ DOCK_BY_ID[ j.to ].name }: +$${ r.pay.toLocaleString( 'en-US' ) }${ r.onTime ? r.k > 1.01 ? ` (fast: +${ Math.round( ( r.k - 1 ) * 100 ) }%)` : '' : ' (late)' }${ j.fragile ? ` · cargo ${ Math.round( j.cond * 100 ) }%` : '' }`, 4200 );
		this.job = null;
		this.offers = null;
		this.offerDock = null;

	}

	// for the HUD: the job (or the dock's offers), the way to go
	hud() {

		if ( ! this.active ) return null;
		const b = this.game.app.boatCtl;
		const j = this.job;
		if ( j ) {

			const d = DOCK_BY_ID[ j.to ];
			const dx = d.x - b.position.x, dz = d.z - b.position.z;
			return { kind: 'job', job: j, to: d, dist: Math.hypot( dx, dz ), bearing: wrap( Math.atan2( dx, dz ) - b.getYaw() ), left: j.limit - j.t };

		}

		if ( this.offers && this.atDock ) return { kind: 'offers', dock: this.atDock, offers: this.offers, slots: this.cargoSlots() };
		if ( this.atDock ) return { kind: 'dock', dock: this.atDock };
		// nearest dock, for a hint
		let best = null, bd = Infinity;
		for ( const d of DOCKS ) {

			const dd = Math.hypot( d.x - b.position.x, d.z - b.position.z );
			if ( dd < bd ) {

				bd = dd;
				best = d;

			}

		}

		return { kind: 'near', dock: best, dist: bd };

	}

}

const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );

export function fmtTime( s ) {

	s = Math.max( 0, Math.round( s ) );
	return `${ Math.floor( s / 60 ) }:${ String( s % 60 ).padStart( 2, '0' ) }`;

}
