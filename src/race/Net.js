import { API } from './Leaderboard.js';

// Online racing, the client side: finding a room (a quick race, a new room, a code), and the room's
// WebSocket (worker/src/room.js and room-core.js): the lobby, the start, everyone's positions, the
// finish, the results.
//
// The clock: the server's (ping / pong every couple of seconds, the offset from the quickest round
// trips), so every game counts the race from the same moment and reports positions on one timeline.
// Each game drives its own craft (no contact between players' craft online: under the delay of the
// internet, a hit would land differently on each screen) and reports where it is NET_HZ times a second.

export const NET_HZ = 8;
export const NET_DELAY = 0.18; // s: others' craft are shown this far in the past, to blend between reports

// the API: the leaderboard's, or (in development) ?mpapi=http://127.0.0.1:8787 for a local worker
export function netApi() {

	if ( import.meta.env && import.meta.env.DEV && typeof location !== 'undefined' ) {

		const q = new URLSearchParams( location.search ).get( 'mpapi' );
		if ( q ) return q.replace( /\/$/, '' );

	}

	return API;

}

async function call( path, body ) {

	const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
	const timer = ctl && setTimeout( () => ctl.abort(), 9000 );
	try {

		const r = await fetch( netApi() + path, body ? { method: 'POST', body: JSON.stringify( body ), headers: { 'Content-Type': 'application/json' }, signal: ctl && ctl.signal } : { signal: ctl && ctl.signal } );
		const j = await r.json().catch( () => ( {} ) );
		if ( ! r.ok ) throw new Error( j.error || `The server said ${ r.status }` );
		return j;

	} catch ( e ) {

		if ( e.name === 'AbortError' || e instanceof TypeError ) throw new Error( "Can't reach the race server. Check your connection and try again." );
		throw e;

	} finally {

		if ( timer ) clearTimeout( timer );

	}

}

export const mpQuick = ( cls ) => call( '/v1/mp/quick', { cls } );
export const mpCreate = ( cls, isPublic ) => call( '/v1/mp/create', { cls, public: isPublic } );
export const mpRooms = ( cls = '' ) => call( `/v1/mp/rooms?cls=${ encodeURIComponent( cls ) }` );
export const mpInfo = ( code ) => call( `/v1/mp/room/${ encodeURIComponent( code ) }/info` );
export const cleanCode = ( s ) => String( s || '' ).toUpperCase().replace( /[^A-Z0-9]/g, '' ).slice( 0, 5 );

export class NetRoom {

	constructor( code ) {

		this.code = code;
		this.ws = null;
		this.you = null;
		this.room = null;
		this.offset = 0; // server ms - local ms
		this.rtt = Infinity;
		this.listeners = new Set();
		this.closed = false;
		this._pingT = null;
		this._samples = [];

	}

	on( fn ) {

		this.listeners.add( fn );
		return () => this.listeners.delete( fn );

	}

	emit( m ) {

		for ( const fn of [ ...this.listeners ] ) {

			try {

				fn( m );

			} catch ( e ) {

				console.error( 'net listener', e );

			}

		}

	}

	// server time, ms
	now() {

		return Date.now() + this.offset;

	}

	// open the room and introduce yourself; resolves on the welcome
	connect( hello ) {

		return new Promise( ( resolve, reject ) => {

			let done = false;
			const url = netApi().replace( /^http/, 'ws' ) + '/v1/mp/room/' + this.code;
			let ws;
			try {

				ws = this.ws = new WebSocket( url );

			} catch ( e ) {

				reject( new Error( "Can't reach the race server" ) );
				return;

			}

			const timer = setTimeout( () => {

				if ( done ) return;
				done = true;
				reject( new Error( 'The race server took too long to answer' ) );
				this.close();

			}, 10000 );
			ws.onopen = () => ws.send( JSON.stringify( { t: 'hello', ...hello } ) );
			ws.onmessage = ( e ) => {

				let m;
				try {

					m = JSON.parse( e.data );

				} catch {

					return;

				}

				if ( m.t === 'welcome' ) {

					this.you = m.you;
					this.room = m.room;
					this.offset = m.now - Date.now();
					this._startPings();
					if ( ! done ) {

						done = true;
						clearTimeout( timer );
						resolve( this );

					}

				} else if ( m.t === 'error' && m.fatal && ! done ) {

					done = true;
					clearTimeout( timer );
					reject( new Error( m.msg ) );
					return;

				} else if ( m.t === 'room' ) this.room = m.room;
				else if ( m.t === 'pong' ) this._pong( m );
				this.emit( m );

			};

			ws.onclose = ( e ) => {

				clearTimeout( timer );
				this._stopPings();
				if ( ! done ) {

					done = true;
					reject( new Error( "Couldn't join the room" ) );

				}

				if ( ! this.closed ) {

					this.closed = true;
					this.emit( { t: 'closed', code: e.code, reason: e.reason } );

				}

			};

		} );

	}

	send( m ) {

		if ( this.ws && this.ws.readyState === 1 ) this.ws.send( JSON.stringify( m ) );

	}

	close() {

		this.closed = true;
		this._stopPings();
		this.listeners.clear();
		if ( this.ws ) try {

			this.ws.close( 1000, 'bye' );

		} catch { /* gone */ }

	}

	get isHost() {

		return !! this.room && this.room.host === this.you;

	}

	me() {

		return this.room ? this.room.players.find( ( p ) => p.id === this.you ) : null;

	}

	// ---- the clock: a few quick pings, then one every 2 s; the offset from the quickest round trips
	_startPings() {

		this._stopPings();
		let n = 0;
		const ping = () => {

			this.send( { t: 'ping', c: Date.now() } );
			n ++;
			this._pingT = setTimeout( ping, n < 5 ? 250 : 2000 );

		};

		ping();

	}

	_stopPings() {

		if ( this._pingT ) clearTimeout( this._pingT );
		this._pingT = null;

	}

	_pong( m ) {

		const t = Date.now(), rtt = t - m.c;
		if ( ! ( rtt >= 0 && rtt < 5000 ) ) return;
		this._samples.push( { rtt, off: m.s - ( m.c + rtt / 2 ) } );
		if ( this._samples.length > 12 ) this._samples.shift();
		const best = this._samples.slice().sort( ( a, b ) => a.rtt - b.rtt ).slice( 0, 3 );
		this.offset = best.reduce( ( s, x ) => s + x.off, 0 ) / best.length;
		this.rtt = best[ 0 ].rtt;

	}

}
