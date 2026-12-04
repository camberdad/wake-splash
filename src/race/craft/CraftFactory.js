import { Group, Mesh, Vector3, Quaternion, Euler } from '../../engine/index.js';
import { VEHICLES } from '../Vehicles.js';
import { CraftLines } from './CraftLines.js';
import { buildPWC } from './PWC.js';
import { buildBoat } from './RaceBoats.js';
import { buildMoreBoat, MORE_BUILDS } from './MoreBoats.js';
import { SUPER_BUILDS } from './SuperBoats.js';
import { HYPER_BUILDS } from './HyperBoats.js';
import { buildRider } from './Rider.js';
import { loadBoatGeometry, hullVolumeFor } from '../../game/Boats.js';
import { BoatModel } from '../../world/BoatModel.js';
import { LAYERS } from '../../core/SceneRenderer.js';

// Builds (once per vehicle, cached) everything a craft needs: its lines floated at its race weight,
// the body geometry, the moving parts (bars / nozzle / drives), the rider(s), the hull-only geometry for
// the water mask and the anchors (nozzle, rooster tail, bow spray, helm eye...). CraftVisual puts one
// in the scene with a racer's livery material.

const _cache = new Map();

export function craftLines( id ) {

	const def = VEHICLES[ id ];
	const lines = new CraftLines( def.hull );
	lines.solveFlotation( def.mass );
	return lines;

}

export async function buildCraftAsset( id ) {

	if ( _cache.has( id ) ) return _cache.get( id );
	const p = ( async () => {

		const def = VEHICLES[ id ];
		const lines = craftLines( id );
		let asset;
		if ( def.build === 'pwc' || def.build === 'standup' ) asset = buildPWC( def, lines );
		else if ( MORE_BUILDS[ def.build ] ) asset = buildMoreBoat( def, lines );
		else if ( SUPER_BUILDS[ def.build ] ) asset = SUPER_BUILDS[ def.build ]( def, lines );
		else if ( HYPER_BUILDS[ def.build ] ) asset = HYPER_BUILDS[ def.build ]( def, lines );
		else if ( def.build ) asset = buildBoat( def, lines );
		else asset = await modelAsset( id, def, lines );
		asset.id = id;
		asset.def = def;
		asset.lines = lines;
		// the HD detail layer's settings ride with the livery dims (applyLivery sets them; null = off)
		if ( asset.livery ) asset.livery.hd = def.hd || null;
		// riders / drivers
		asset.riders = [];
		if ( asset.rider ) asset.riders.push( buildRider( asset.rider, asset ) );
		if ( asset.crew ) for ( const c of asset.crew ) asset.riders.push( buildRider( c.pose, { anchors: { ...asset.anchors, ...c.anchors } } ) );
		// the water mask volume (no sea drawn inside the hull)
		if ( asset.hull ) {

			try {

				asset.hullVolume = hullVolumeFor( asset.hull, Math.min( 1.2, Math.max( 0.3, lines.sheerY( 0.3 ) - 0.02 ) ) );

			} catch ( e ) {

				console.warn( 'hull volume', id, e );

			}

		}

		return asset;

	} )();
	_cache.set( id, p );
	p.catch( ( e ) => {

		console.error( 'craft build failed', id, e );
		_cache.delete( id );

	} );
	return p;

}

// one of Water Wars' boats as a race craft: the converted model (or the procedural lobster boat)
let _lobster = null;
async function modelAsset( id, def, lines ) {

	if ( def.model === 'lobster' ) {

		if ( ! _lobster ) _lobster = new BoatModel();
		const m = _lobster;
		return {
			meshes: m.meshes, lobster: m,
			parts: {},
			anchors: {
				nozzle: m.propeller.clone(), rooster: m.propeller.clone(), helmEye: m.helmEye.clone(),
				bowSpray: m.bowSprayPoints.map( ( p ) => p.clone() ),
			},
			hull: null, hullVolume: m.createHullVolumeGeometry(),
			livery: { length: def.hull.L, chineY: 0, sheerY: 1, numH: 0, numZ: 0, numY: 0 },
		};

	}

	const fitDef = { ...def.fit, model: def.model };
	const g = await loadBoatGeometry( 'race-' + id, fitDef );
	const L = def.fit.length;
	return {
		body: g,
		parts: {},
		anchors: {
			nozzle: new Vector3( 0, - def.fit.draft * 0.6, - L / 2 + 0.2 ),
			rooster: new Vector3( 0, 0, - L / 2 - 0.2 ),
			helmEye: new Vector3( 0, 2.6, 0 ),
			bowSpray: [ 0.25, 0.32, 0.38 ].flatMap( ( f ) => [ 1, - 1 ].map( ( s ) => new Vector3( s * ( lines.halfBeamAt( L * f ) + 0.02 ), 0.05, L * f ) ) ),
		},
		hull: g,
		livery: { length: L, chineY: 0, sheerY: 1, numH: 0, numZ: 0, numY: 0 },
	};

}

// ---------------------------------------------------------------- an instance in the scene

const _q = new Quaternion();
const _e = new Euler();

export class CraftVisual {

	constructor( { material, glass, name = 'craft' } ) {

		this.group = new Group();
		this.group.name = name;
		this.material = material;
		this.glass = glass;
		this.asset = null;
		this.meshes = [];
		this.bars = null;
		this.nozzle = null;
		this.upper = [];
		this.lean = 0;
		this.tuck = 0;

	}

	setAsset( asset ) {

		if ( this.asset === asset ) return;
		for ( const m of this.meshes ) m.parent && m.parent.remove( m );
		this.meshes = [];
		this.upper = [];
		this.bars = this.nozzle = null;
		this.asset = asset;
		const add = ( geo, mat, parent = this.group, name = 'part' ) => {

			const m = new Mesh( geo, mat );
			m.name = this.group.name + '-' + name;
			m.castShadow = true;
			m.receiveShadow = true;
			parent.add( m );
			this.meshes.push( m );
			return m;

		};

		if ( asset.meshes ) {

			// the lobster boat: its own meshes and materials (shared geometry)
			for ( const [ k, src ] of Object.entries( asset.meshes ) ) {

				const m = new Mesh( src.geometry, src.material );
				m.name = this.group.name + '-lobster-' + k;
				m.position.copy( src.position );
				m.quaternion.copy( src.quaternion );
				m.castShadow = k !== 'glass';
				m.receiveShadow = true;
				if ( k === 'glass' || k === 'trap' ) m.layers.set( LAYERS.TRANSPARENT );
				if ( src.parent && src.parent !== asset.lobster.group ) {

					// the wheel hangs on a pivot: keep its transform
					src.parent.updateMatrix();
					m.applyMatrix4( src.parent.matrix );

				}

				this.group.add( m );
				this.meshes.push( m );

			}

		} else {

			add( asset.body, this.material, this.group, 'body' );
			if ( asset.glassGeo && this.glass ) {

				const g = add( asset.glassGeo, this.glass, this.group, 'glass' );
				g.castShadow = false;
				g.layers.set( LAYERS.TRANSPARENT );
				g.renderOrder = 1;

			}

		}

		const pivotPart = ( part, name ) => {

			if ( ! part ) return null;
			const pivot = new Group();
			pivot.position.copy( part.pivot );
			this.group.add( pivot );
			const inner = new Group();
			pivot.add( inner );
			const geo = part.geo || part.kit.merged( 'p' );
			part.geo = geo;
			const m = new Mesh( geo, this.material );
			m.name = this.group.name + '-' + name;
			m.castShadow = true;
			m.receiveShadow = true;
			inner.add( m );
			this.meshes.push( pivot );
			// a propeller on the drive: it swings with the drive and spins on its own shaft
			if ( part.prop ) {

				const spin = new Group();
				spin.position.copy( part.prop.pos );
				inner.add( spin );
				const pm = new Mesh( part.prop.geo, this.material );
				pm.name = this.group.name + '-prop';
				pm.castShadow = true;
				spin.add( pm );
				this.props.push( spin );

			}

			return { pivot, inner, part };

		};

		this.props = [];
		this.bars = pivotPart( asset.parts.bars, 'bars' );
		this.nozzle = pivotPart( asset.parts.nozzle, 'nozzle' );
		this.drives = ( asset.parts.drives || [] ).map( ( d, i ) => pivotPart( d, 'drive' + i ) );

		for ( const r of asset.riders || [] ) {

			add( r.lower, this.material, this.group, 'riderLegs' );
			const hip = new Group();
			hip.position.copy( r.hip );
			this.group.add( hip );
			this.meshes.push( hip );
			add( r.upper, this.material, hip, 'riderBody' );
			this.upper.push( hip );

		}

		this.update( 0, 0, 0, 0 );

	}

	// steer -1..1 (port +), lean (rad, + = port side down: the rider leans into the turn), tuck 0..1 (crouch
	// at speed), propRot (rad)
	update( steer, lean = 0, tuck = 0, propRot = 0 ) {

		if ( this.bars ) {

			const p = this.bars.part;
			if ( p.pitch ) this.bars.pivot.rotation.set( p.pitch, steer * p.maxTurn, 0, 'YXZ' );
			else this.bars.pivot.rotation.set( 0, steer * p.maxTurn, 0 );

		}

		if ( this.nozzle ) this.nozzle.pivot.rotation.set( 0, - steer * this.nozzle.part.maxTurn, 0 );
		for ( const d of this.drives || [] ) d.pivot.rotation.set( 0, - steer * d.part.maxTurn, 0 );
		for ( const pr of this.props || [] ) pr.rotation.z = propRot;
		for ( const h of this.upper ) {

			// the rider leans into the turn (roll about the hip) and tucks forward at speed
			_e.set( tuck * 0.25, steer * 0.12, - lean * 0.6, 'YXZ' );
			h.quaternion.copy( _q.setFromEuler( _e ) );

		}

	}

}
