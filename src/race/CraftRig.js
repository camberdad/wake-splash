import { Group, Vector3 } from '../engine/index.js';
import { CraftVisual } from './craft/CraftFactory.js';

// The player's craft as the rest of the engine sees it (Water Wars' BoatModel interface): one group in
// the scene whose contents change with the craft chosen in the garage, plus the anchor points the
// physics, the wake, the spray and the audio read (all in the boat frame).
export class CraftRig {

	constructor( { material, glass } ) {

		this.group = new Group();
		this.group.name = 'PlayerCraft';
		this.visual = new CraftVisual( { material, glass, name: 'player' } );
		this.group.add( this.visual.group );
		this.material = material;
		this.propeller = new Vector3( 0, - 0.1, - 1.6 );
		this.rudder = new Vector3( 0, - 0.1, - 1.6 );
		this.helmEye = new Vector3( 0, 1.4, 0 );
		this.boardPoint = new Vector3( 0, 0.4, - 1 );
		this.exitPoints = [];
		this.bowSprayPoints = [];
		this.colliders = []; // (no wheelhouse boxes for the spray to hit)
		this.hullSamples = [];
		this.lines = null;
		this.asset = null;
		this._steer = 0;
		this._throttle = 0;
		this._rpm = 0;
		this._prop = 0;
		this.lean = 0;
		this.tuck = 0;

	}

	setAsset( asset ) {

		this.asset = asset;
		this.lines = asset.lines;
		this.visual.setAsset( asset );
		const A = asset.anchors;
		this.propeller.copy( A.nozzle );
		this.rudder.copy( A.nozzle );
		this.helmEye.copy( A.helmEye );
		this.bowSprayPoints = A.bowSpray || [];
		const L = asset.lines;
		this.boardPoint.set( 0, L.sheerY( 0.2 ), L.zAt( 0.2 ) );
		this.exitPoints = [ new Vector3( L.sheerX( 0.4 ), L.sheerY( 0.4 ), L.zAt( 0.4 ) ), new Vector3( - L.sheerX( 0.4 ), L.sheerY( 0.4 ), L.zAt( 0.4 ) ) ];

	}

	createHullVolumeGeometry() {

		return this.asset && this.asset.hullVolume;

	}

	setThrottle( t ) {

		this._throttle = t;

	}

	setSteering( s ) {

		this._steer = s;

	}

	setPropellerRPM( r ) {

		this._rpm = r;

	}

	setNavLights() {}

	update( dt ) {

		if ( ! ( dt > 0 ) ) return;
		// displayed prop speed saturates so it doesn't strobe
		const rps = this._rpm / 60;
		this._prop = ( this._prop + 6 * Math.tanh( rps / 6 ) * Math.PI * 2 * dt ) % ( Math.PI * 2 );
		this.visual.update( this._steer, this.lean, this.tuck, this._prop );

	}

}
