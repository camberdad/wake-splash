import { RoomCore, CLASSES } from './room-core.js';

// The Durable Objects behind online racing (see room-core.js for a room's rules):
//
//   RaceRoom   one per room code: holds the players' WebSockets and the room (RoomCore), relays their
//              positions, ticks every 2 s (a race that has waited long enough, silent players), and
//              tells the Lobby how it's doing
//   Lobby      one for everyone: the open rooms, for quick races (the fullest public room of a class with
//              a space in its lobby) and the list of rooms to join
//
// A room's code and class are kept in its storage when it's made, so a room nobody has joined yet (or
// that the platform moved) is still there to join; it's forgotten when it's been empty for a while.

const MSG_MAX = 2048; // chars a message may be
const RATE = 40; // messages a socket may send a second
const EMPTY_TTL = 10 * 60000; // ms a room may stay empty before its code is free again

const json = ( body, status = 200 ) => new Response( JSON.stringify( body ), { status, headers: { 'Content-Type': 'application/json' } } );

export class RaceRoom {

	constructor( state, env ) {

		this.state = state;
		this.env = env;
		this.core = null;
		this.socks = new Map(); // id -> WebSocket
		this.timer = null;
		this.reportT = 0;
		this.lastSummary = '';

	}

	async load() {

		if ( this.core ) return this.core;
		const meta = await this.state.storage.get( 'meta' );
		if ( ! meta ) return null;
		if ( meta.emptySince && Date.now() - meta.emptySince > EMPTY_TTL ) return null;
		this.core = new RoomCore( meta.code, { cls: meta.cls, isPublic: meta.public } );
		return this.core;

	}

	async fetch( req ) {

		const url = new URL( req.url );
		if ( url.pathname === '/init' ) {

			// a new room ( from /v1/mp/create or a quick race with no room to join )
			const b = await req.json();
			if ( await this.load() ) return json( { error: 'taken' }, 409 );
			const meta = { code: b.code, cls: CLASSES.includes( b.cls ) ? b.cls : 'pwc-rec', public: !! b.public, created: Date.now(), emptySince: Date.now() };
			await this.state.storage.put( 'meta', meta );
			this.core = new RoomCore( meta.code, { cls: meta.cls, isPublic: meta.public } );
			await this.report( true );
			return json( { ok: true, room: this.core.summary() } );

		}

		const core = await this.load();
		if ( url.pathname.endsWith( '/info' ) ) return core ? json( { room: core.summary() } ) : json( { error: 'No room with that code' }, 404 );
		if ( req.headers.get( 'Upgrade' ) !== 'websocket' ) return json( { error: 'expected a websocket' }, 426 );
		const pair = new WebSocketPair();
		const [ client, ws ] = Object.values( pair );
		ws.accept();
		if ( ! core ) {

			ws.send( JSON.stringify( { t: 'error', msg: 'No room with that code (it may have closed)', fatal: true } ) );
			ws.close( 4004, 'no room' );
			return new Response( null, { status: 101, webSocket: client } );

		}

		const id = crypto.randomUUID().replace( /-/g, '' ).slice( 0, 10 );
		let joined = false, n = 0, win = Date.now();
		ws.addEventListener( 'message', ( ev ) => {

			const now = Date.now();
			if ( now - win > 1000 ) {

				win = now;
				n = 0;

			}

			if ( ++ n > RATE || typeof ev.data !== 'string' || ev.data.length > MSG_MAX ) {

				ws.close( 4008, 'too much' );
				return;

			}

			let msg;
			try {

				msg = JSON.parse( ev.data );

			} catch {

				return;

			}

			if ( ! joined ) {

				if ( msg.t !== 'hello' ) return;
				const r = core.join( id, msg, now );
				if ( r.error ) {

					ws.send( JSON.stringify( { t: 'error', msg: r.error, fatal: true } ) );
					ws.close( 4000, 'refused' );
					return;

				}

				joined = true;
				this.socks.set( id, ws );
				this.state.storage.get( 'meta' ).then( ( m ) => m && m.emptySince && this.state.storage.put( 'meta', { ...m, emptySince: 0 } ) );
				this.ensureTimer();
				this.send( r.out );
				this.report();
				return;

			}

			this.send( core.message( id, msg, now ) );
			if ( msg.t !== 'st' && msg.t !== 'ping' ) this.report();

		} );
		const gone = () => {

			if ( ! this.socks.has( id ) ) return;
			this.socks.delete( id );
			this.send( core.leave( id ) );
			this.report();

		};

		ws.addEventListener( 'close', gone );
		ws.addEventListener( 'error', gone );
		return new Response( null, { status: 101, webSocket: client } );

	}

	send( out ) {

		for ( const o of out ) {

			if ( o.drop ) {

				const ws = this.socks.get( o.drop );
				this.socks.delete( o.drop );
				try {

					ws && ws.close( 4001, 'quiet too long' );

				} catch { /* gone */ }

				continue;

			}

			const text = JSON.stringify( o.msg );
			for ( const [ id, ws ] of this.socks ) {

				if ( o.to === '*' || o.to === id || ( o.to[ 0 ] === '!' && o.to.slice( 1 ) !== id ) ) {

					try {

						ws.send( text );

					} catch { /* closing */ }

				}

			}

		}

	}

	ensureTimer() {

		if ( this.timer ) return;
		this.timer = setInterval( () => {

			if ( ! this.core ) return;
			this.send( this.core.tick() );
			if ( Date.now() - this.reportT > 15000 ) this.report( true );
			if ( ! this.socks.size ) {

				clearInterval( this.timer );
				this.timer = null;
				this.state.storage.get( 'meta' ).then( ( m ) => m && this.state.storage.put( 'meta', { ...m, emptySince: Date.now() } ) );

			}

		}, 2000 );

	}

	// tell the Lobby (when something it lists changed, or every 15 s)
	async report( force = false ) {

		if ( ! this.core || ! this.env.LOBBY ) return;
		const s = this.core.summary();
		const key = JSON.stringify( s );
		if ( ! force && key === this.lastSummary ) return;
		this.lastSummary = key;
		this.reportT = Date.now();
		try {

			await this.env.LOBBY.get( this.env.LOBBY.idFromName( 'lobby' ) ).fetch( 'https://lobby/report', { method: 'POST', body: key } );

		} catch { /* the list catches up next time */ }

	}

}

export class Lobby {

	constructor( state ) {

		this.state = state;
		this.rooms = new Map(); // code -> { ...summary, seen }

	}

	live() {

		const now = Date.now();
		for ( const [ code, r ] of this.rooms ) if ( now - r.seen > 40000 || r.players === 0 && now - r.seen > 20000 ) this.rooms.delete( code );
		return [ ...this.rooms.values() ];

	}

	async fetch( req ) {

		const url = new URL( req.url );
		if ( url.pathname === '/report' ) {

			const s = await req.json();
			if ( s && s.code ) this.rooms.set( s.code, { ...s, seen: Date.now() } );
			return json( { ok: true } );

		}

		if ( url.pathname === '/quick' ) {

			// the fullest public room of the class still in its lobby with a space
			const cls = url.searchParams.get( 'cls' );
			const pick = this.live().filter( ( r ) => r.public && r.cls === cls && r.state === 'lobby' && r.players < r.max && r.players > 0 )
				.sort( ( a, b ) => b.players - a.players )[ 0 ];
			return json( { code: pick ? pick.code : null } );

		}

		if ( url.pathname === '/list' ) {

			const cls = url.searchParams.get( 'cls' );
			const rooms = this.live().filter( ( r ) => r.public && r.players > 0 && ( ! cls || r.cls === cls ) )
				.sort( ( a, b ) => ( a.state === 'lobby' ? 0 : 1 ) - ( b.state === 'lobby' ? 0 : 1 ) || b.players - a.players )
				.slice( 0, 30 ).map( ( { seen, ...r } ) => r );
			return json( { rooms } );

		}

		return json( { error: 'not found' }, 404 );

	}

}
