// Wake Splash online racing: one race room's rules, kept apart from the Durable Object (room.js) that
// holds its sockets, so Node tests can drive it (test/race-net.mjs).
//
// A room has a class (every craft in it is of that class), a host (the first in; the next oldest when
// they go) who picks the course and laps and starts the race, and up to MAX racers. Its life:
//
//   lobby     players come and go, pick their craft (of the room's class) and say they're ready
//   racing    the host started: everyone then in the lobby races, from `startAt` (server ms, a few seconds
//             ahead so every client can load the course and run its flyover and lights together).
//             Each client drives its own craft and reports where it is (`st`, ~8 a second), relayed to
//             the others; it reports its finish (`finish`). Players who join meanwhile wait for the next.
//   results   everyone home (or gone), or FINISH_WAIT after the first finisher: the order by time
//             (+ missed-gate penalties), then whoever didn't finish by how far they got. Then the lobby
//             again: everyone's `ready` clears for the next race.
//
// Messages are small JSON objects with a `t` (type). The core returns what to send:
// [ { to: id | '*' | '!id' (everyone but id), msg } ].

export const MAX = 8;
export const START_DELAY = 8000; // ms from the host's start to the lights going out
export const FINISH_WAIT = 60000; // ms after the first finisher before the rest are called in
export const RACE_LIMIT = 15 * 60000; // a race that runs this long ends anyway
export const CLASSES = [ 'pwc-rec', 'pwc-pro', 'sport', 'offshore', 'unlimited', 'classic' ]; // (Vehicles.js)

const BLOCK = [ 'fuck', 'shit', 'cunt', 'nigg', 'faggot', 'rapist', 'nazi', 'hitler', 'whore', 'slut', 'bitch', 'retard', 'pussy' ];

export function cleanName( raw ) {

	const name = String( raw || '' ).normalize( 'NFKC' ).replace( /[^\p{L}\p{N} ._'-]/gu, '' ).replace( /\s+/g, ' ' ).trim().slice( 0, 16 );
	if ( name.length < 2 ) return null;
	const flat = name.toLowerCase().replace( /[^a-z]/g, '' ).replace( /0/g, 'o' );
	if ( BLOCK.some( ( w ) => flat.includes( w ) ) ) return null;
	return name;

}

const num = ( v, lo, hi, d = 0 ) => {

	const n = Number( v );
	return Number.isFinite( n ) ? Math.max( lo, Math.min( hi, n ) ) : d;

};
const word = ( v, max = 24 ) => String( v || '' ).replace( /[^a-z0-9_@-]/gi, '' ).slice( 0, max );
const colour = ( v ) => Math.round( num( v, 0, 0xffffff, 0xffffff ) );

function livery( l ) {

	l = l && typeof l === 'object' ? l : {};
	return { a: colour( l.a ), b: colour( l.b ), c: colour( l.c ), d: colour( l.d ), style: Math.round( num( l.style, 0, 9, 1 ) ), gloss: Math.round( num( l.gloss, 0, 3, 1 ) ) };

}

export class RoomCore {

	constructor( code, { cls = 'pwc-rec', isPublic = true, now = Date.now() } = {} ) {

		this.code = code;
		this.cls = CLASSES.includes( cls ) ? cls : 'pwc-rec';
		this.isPublic = isPublic;
		this.players = new Map(); // id -> player
		this.host = null;
		this.state = 'lobby';
		this.settings = { track: null, laps: 0, reverse: false };
		this.race = null; // { startAt, ids, finish: Map, seq }
		this.seq = 0;
		this.created = now;
		this.touched = now;
		this.lastResults = null;

	}

	get count() {

		return this.players.size;

	}

	// the room as the clients see it
	view() {

		return {
			code: this.code, cls: this.cls, public: this.isPublic, host: this.host, state: this.state, settings: this.settings, max: MAX,
			players: [ ...this.players.values() ].map( ( p ) => ( { id: p.id, name: p.name, number: p.number, craft: p.craft, livery: p.livery, ready: p.ready, racing: p.racing } ) ),
			startAt: this.race ? this.race.startAt : null,
		};

	}

	// a socket's first message: who they are. Returns { ok, out } or { error }
	join( id, hello, now = Date.now() ) {

		if ( this.players.has( id ) ) return { error: 'Already in the room' };
		if ( this.players.size >= MAX ) return { error: 'The room is full' };
		const h = hello || {};
		const name = cleanName( h.name );
		if ( ! name ) return { error: 'Pick a racer name of 2 to 16 letters first' };
		if ( h.cls !== this.cls ) return { error: `This room races ${ this.cls } craft` };
		const p = {
			id, name, number: Math.round( num( h.number, 1, 99, 7 ) ), craft: word( h.craft ), livery: livery( h.livery ),
			ready: false, racing: false, joined: now, last: now,
		};
		this.players.set( id, p );
		if ( ! this.host ) this.host = id;
		this.touched = now;
		return { ok: true, out: [ { to: id, msg: { t: 'welcome', you: id, room: this.view(), now } }, { to: '!' + id, msg: { t: 'room', room: this.view() } } ] };

	}

	leave( id, now = Date.now() ) {

		const p = this.players.get( id );
		if ( ! p ) return [];
		this.players.delete( id );
		this.touched = now;
		if ( this.host === id ) {

			// the next oldest takes over
			const next = [ ...this.players.values() ].sort( ( a, b ) => a.joined - b.joined )[ 0 ];
			this.host = next ? next.id : null;

		}

		const out = [ { to: '*', msg: { t: 'left', id } } ];
		if ( this.race && this.race.ids.includes( id ) && ! this.race.finish.has( id ) ) this.race.gone.add( id );
		out.push( ...this.checkEnd( now ) );
		out.push( { to: '*', msg: { t: 'room', room: this.view() } } );
		return out;

	}

	// a message from player id
	message( id, msg, now = Date.now() ) {

		const p = this.players.get( id );
		if ( ! p || ! msg || typeof msg !== 'object' ) return [];
		p.last = now;
		const isHost = id === this.host;
		switch ( msg.t ) {

			case 'ping':
				return [ { to: id, msg: { t: 'pong', c: msg.c, s: now } } ];

			case 'st': {

				// where they are in the race: relayed as is (numbers only), tagged with who
				if ( this.state !== 'racing' || ! p.racing ) return [];
				const s = { t: 'st', id };
				for ( const k of [ 'rt', 'x', 'z', 'y', 'yaw', 'u', 'thr', 'str', 'rpm', 'prog', 'lap', 'boost' ] ) if ( msg[ k ] !== undefined ) s[ k ] = num( msg[ k ], - 1e6, 1e6 );
				this.progress( id, s.prog );
				return [ { to: '!' + id, msg: s } ];

			}

			case 'finish': {

				if ( this.state !== 'racing' || ! p.racing || this.race.finish.has( id ) ) return [];
				const elapsed = ( now - this.race.startAt ) / 1000;
				// the client's own race clock (synced to this one), allowed to beat the server's by a little latency
				const time = Math.max( num( msg.time, 1, 3600, elapsed ), elapsed - 2 );
				const f = { id, time, penalty: num( msg.penalty, 0, 600 ), best: msg.best ? num( msg.best, 1, 3600 ) : null };
				this.race.finish.set( id, f );
				if ( ! this.race.firstAt ) this.race.firstAt = now;
				return [ { to: '*', msg: { t: 'finish', ...f } }, ...this.checkEnd( now ) ];

			}

			case 'retire':
				// out of the race (left it for the lobby): counted as not finishing
				if ( this.state !== 'racing' || ! p.racing || this.race.finish.has( id ) ) return [];
				this.race.gone.add( id );
				return [ { to: '!' + id, msg: { t: 'left', id } }, ...this.checkEnd( now ) ];

			case 'ready':
				if ( this.state !== 'lobby' ) return [];
				p.ready = !! msg.on;
				return [ { to: '*', msg: { t: 'room', room: this.view() } } ];

			case 'craft': {

				if ( this.state !== 'lobby' && p.racing ) return [];
				if ( msg.cls !== this.cls ) return [ { to: id, msg: { t: 'error', msg: `This room races ${ this.cls } craft` } } ];
				p.craft = word( msg.craft );
				p.livery = livery( msg.livery );
				if ( msg.number ) p.number = Math.round( num( msg.number, 1, 99, p.number ) );
				return [ { to: '*', msg: { t: 'room', room: this.view() } } ];

			}

			case 'set': {

				if ( ! isHost || this.state !== 'lobby' ) return [];
				if ( msg.track !== undefined ) this.settings.track = word( msg.track ) || null;
				if ( msg.laps !== undefined ) this.settings.laps = Math.round( num( msg.laps, 0, 20 ) );
				if ( msg.reverse !== undefined ) this.settings.reverse = !! msg.reverse;
				if ( msg.public !== undefined ) this.isPublic = !! msg.public;
				// a new course: everyone confirms again
				for ( const q of this.players.values() ) if ( q.id !== id ) q.ready = false;
				return [ { to: '*', msg: { t: 'room', room: this.view() } } ];

			}

			case 'start': {

				if ( ! isHost || this.state !== 'lobby' ) return [];
				if ( ! this.settings.track ) return [ { to: id, msg: { t: 'error', msg: 'Pick a course first' } } ];
				const waiting = [ ...this.players.values() ].filter( ( q ) => q.id !== id && ! q.ready );
				if ( waiting.length ) return [ { to: id, msg: { t: 'error', msg: `Waiting for ${ waiting.map( ( q ) => q.name ).join( ', ' ) } to be ready` } } ];
				return this.start( now );

			}

			default:
				return [];

		}

	}

	start( now = Date.now() ) {

		// the grid: the host's choice of course; everyone in the lobby, in a shuffled order
		const ids = [ ...this.players.keys() ];
		for ( let i = ids.length - 1; i > 0; i -- ) {

			const j = Math.floor( Math.random() * ( i + 1 ) );
			[ ids[ i ], ids[ j ] ] = [ ids[ j ], ids[ i ] ];

		}

		this.seq ++;
		this.state = 'racing';
		this.race = { seq: this.seq, startAt: now + START_DELAY, ids, finish: new Map(), gone: new Set(), firstAt: 0, last: new Map(), names: new Map() };
		for ( const p of this.players.values() ) {

			p.racing = true;
			p.ready = false;

		}

		const racers = ids.map( ( id ) => {

			const p = this.players.get( id );
			this.race.names.set( id, { name: p.name, number: p.number, craft: p.craft } );
			return { id, name: p.name, number: p.number, craft: p.craft, livery: p.livery };

		} );
		return [
			{ to: '*', msg: { t: 'start', seq: this.seq, startAt: this.race.startAt, now, settings: this.settings, cls: this.cls, racers } },
			{ to: '*', msg: { t: 'room', room: this.view() } },
		];

	}

	// the race is over when everyone who started is home or gone, FINISH_WAIT after the first finisher,
	// or at RACE_LIMIT
	checkEnd( now = Date.now() ) {

		const R = this.race;
		if ( this.state !== 'racing' || ! R ) return [];
		const out = R.ids.every( ( id ) => R.finish.has( id ) || R.gone.has( id ) || ! this.players.has( id ) );
		const waited = R.firstAt && now - R.firstAt > FINISH_WAIT;
		const limit = now - R.startAt > RACE_LIMIT;
		if ( ! out && ! waited && ! limit ) return [];
		return this.end( now );

	}

	// note how far a racer has got (for the order of those who don't finish)
	progress( id, prog ) {

		if ( this.race ) this.race.last.set( id, num( prog, - 1e6, 1e6 ) );

	}

	end( now = Date.now() ) {

		const R = this.race;
		const fin = [ ...R.finish.values() ].sort( ( a, b ) => ( a.time + a.penalty ) - ( b.time + b.penalty ) );
		const rest = R.ids.filter( ( id ) => ! R.finish.has( id ) ).sort( ( a, b ) => ( R.last.get( b ) ?? - 1e9 ) - ( R.last.get( a ) ?? - 1e9 ) );
		const nameOf = ( id ) => {

			const p = this.players.get( id ) || R.names.get( id );
			return p ? { name: p.name, number: p.number, craft: p.craft } : { name: 'Gone', number: 0, craft: '' };

		};

		const order = [
			...fin.map( ( f ) => ( { id: f.id, ...nameOf( f.id ), time: f.time, penalty: f.penalty, best: f.best, dnf: false } ) ),
			...rest.map( ( id ) => ( { id, ...nameOf( id ), time: null, penalty: 0, best: null, dnf: true, gone: R.gone.has( id ) || ! this.players.has( id ) } ) ),
		];
		this.lastResults = { seq: R.seq, order, field: R.ids.length };
		this.state = 'lobby';
		this.race = null;
		this.touched = now;
		for ( const p of this.players.values() ) {

			p.racing = false;
			p.ready = false;

		}

		return [ { to: '*', msg: { t: 'results', ...this.lastResults } }, { to: '*', msg: { t: 'room', room: this.view() } } ];

	}

	// called every few seconds: the end of a race that's waited long enough, and players silent too long
	tick( now = Date.now() ) {

		const out = [];
		for ( const p of [ ...this.players.values() ] ) if ( now - p.last > 45000 ) out.push( { drop: p.id }, ...this.leave( p.id, now ) );
		out.push( ...this.checkEnd( now ) );
		return out;

	}

	// what the matchmaking list shows
	summary() {

		return { code: this.code, cls: this.cls, public: this.isPublic, players: this.players.size, max: MAX, state: this.state, track: this.settings.track, host: this.host ? this.players.get( this.host )?.name : null };

	}

}
