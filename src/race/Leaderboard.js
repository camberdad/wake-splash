// The online leaderboard (the Cloudflare Worker in worker/): your career's rank, rating and stats, and
// your best lap on each course, posted after each race once you have joined with a racer name; the
// boards read back for the Leaderboard screen. Nothing is posted until you join, and only what is
// listed in payload() (no personal details).

const API = ( import.meta.env && import.meta.env.VITE_LEADERBOARD_URL ) || 'https://wakesplash-api.camberdad.com';

async function call( path, opts = {} ) {

	const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
	const timer = ctl && setTimeout( () => ctl.abort(), 8000 );
	try {

		const r = await fetch( API + path, { ...opts, signal: ctl && ctl.signal } );
		const body = await r.json().catch( () => ( {} ) );
		if ( ! r.ok ) throw new Error( body.error || `The leaderboard said ${ r.status }` );
		return body;

	} catch ( e ) {

		if ( e.name === 'AbortError' || e instanceof TypeError ) throw new Error( 'Can’t reach the leaderboard (offline?)' );
		throw e;

	} finally {

		if ( timer ) clearTimeout( timer );

	}

}

export class Leaderboard {

	constructor( state ) {

		this.state = state;
		this.last = null; // the last post's answer ( { position, total } )
		this._busy = null;
		this._again = false;

	}

	get joined() {

		const o = this.state.online;
		return !! ( o && o.joined && this.state.name );

	}

	payload() {

		const st = this.state;
		return {
			id: st.online.id, secret: st.online.secret,
			name: st.name, number: st.number, rank: st.rank.name,
			rep: Math.round( st.rep ), rating: Math.round( st.rating ), peak: Math.round( st.peakRating ),
			races: st.stats.races, wins: st.stats.wins, podiums: st.stats.podiums, medals: st.stats.medals || 0,
			laps: st.records,
		};

	}

	// post the career (after a race, on joining, on a name change); one at a time, the latest wins
	async submit() {

		if ( ! this.joined ) return null;
		if ( this._busy ) {

			this._again = true;
			return this._busy;

		}

		this._busy = ( async () => {

			try {

				let r;
				for ( let k = 0; k < 2; k ++ ) {

					try {

						r = await call( '/v1/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( this.payload() ) } );
						break;

					} catch ( e ) {

						// posted a moment ago: wait out the rate limit once
						if ( k === 0 && /slow down/i.test( e.message ) ) await new Promise( ( res ) => setTimeout( res, 4500 ) );
						else throw e;

					}

				}

				this.last = r;
				return r;

			} finally {

				this._busy = null;
				if ( this._again ) {

					this._again = false;
					setTimeout( () => this.submit().catch( () => {} ), 4500 );

				}

			}

		} )();
		return this._busy;

	}

	async join( name ) {

		const st = this.state;
		const n = String( name || '' ).trim().slice( 0, 16 );
		if ( n.length < 2 ) throw new Error( 'Pick a racer name of 2 to 16 letters' );
		const before = { name: st.name, joined: st.online.joined };
		st.name = n;
		st.online.joined = true;
		try {

			const r = await this.submit();
			st.name = r.name || n;
			st.save();
			return r;

		} catch ( e ) {

			st.name = before.name;
			st.online.joined = before.joined;
			throw e;

		}

	}

	leave() {

		this.state.online.joined = false;
		this.state.save();

	}

	top( by = 'rating' ) {

		return call( `/v1/top?by=${ by === 'rep' ? 'rep' : 'rating' }&limit=50&me=${ encodeURIComponent( this.state.online.id ) }` );

	}

	laps( track ) {

		return call( `/v1/laps?track=${ encodeURIComponent( track ) }&limit=25&me=${ encodeURIComponent( this.state.online.id ) }` );

	}

	tracks() {

		return call( '/v1/tracks' );

	}

}
