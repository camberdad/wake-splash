import { SPONSOR_BY_ID, sponsorZone, sponsorCovers, RIDE_MIN_MPH } from './Career.js';
import { VEHICLES, MPH } from './Vehicles.js';

// Your sponsor's home zone (Career.js): riding there in a craft they back pays by the kilometre, with
// a bonus every 5 km and for each of their top speeds hit there (RaceState.sponsorRide does the sums).
// Runs in free ride and in races (not in the menus, nor on a dealership test ride); the HUD shows the
// sponsor's badge, whether you're in their zone and the way to it. The pay trickles into the save
// quietly every few seconds; the bonuses save at once.

export class SponsorRide {

	constructor( game ) {

		this.game = game;
		this.info = null;
		this._saveT = 0;

	}

	update( dt ) {

		const g = this.game, st = g.state, b = g.app.boatCtl;
		const c = st.sponsor, sp = c && SPONSOR_BY_ID[ c.id ];
		this.info = null;
		if ( ! sp ) return;
		const zone = sponsorZone( sp );
		const def = VEHICLES[ g._craftId ];
		const covered = def && sponsorCovers( sp, def.class );
		const riding = ( g.mode === 'free' || ( g.race && g.race.phase === 'go' ) ) && ! g.paused && ! g._preview;
		const dx = zone.x - b.position.x, dz = zone.z - b.position.z;
		const dist = Math.hypot( dx, dz );
		const inside = dist < zone.r;
		const mph = b.speed / MPH;
		if ( riding && inside && covered ) {

			const r = st.sponsorRide( b.speed * dt, mph, def.class );
			if ( r ) for ( const e of r.events ) {

				if ( e.kind === 'speed' ) g.toast( `${ sp.name }: ${ e.mph } mph in ${ zone.name } · +$${ e.pay.toLocaleString( 'en-US' ) }`, 3000 );
				else g.toast( `${ sp.name }: ${ e.km } km in ${ zone.name } · +$${ e.pay.toLocaleString( 'en-US' ) }`, 3000 );

			}

		}

		this._saveT -= dt;
		if ( st._dirty && this._saveT <= 0 ) {

			st.saveQuiet();
			this._saveT = 8;

		}

		const ride = c.ride || {};
		this.info = {
			name: sp.name, color: sp.color, zone, inside, covered, dist, dx, dz, mph,
			perKm: sp.ride.km, earned: ride.earned || 0, km: ( ride.m || 0 ) / 1000,
			next: sp.ride.speeds.find( ( [ s ] ) => ! ( ride.speeds || [] ).includes( s ) ),
			minMph: RIDE_MIN_MPH,
		};

	}

}
