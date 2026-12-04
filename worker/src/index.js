// Wake Splash online leaderboard: a Cloudflare Worker over a D1 database (schema.sql).
//
//   POST /v1/submit   { id, secret, name, number, rank, rep, rating, peak, races, wins, podiums, medals,
//                       earned, dist, deliveries, laps: { "<track>:<class>": seconds } }  -> { ok, position, total }
//                     (earned $, dist m and deliveries only ever rise: an older client that leaves them
//                     out keeps the last values)
//                     a career's id is claimed by its first submit; later submits must carry the same
//                     secret (only its SHA-256 is kept). Lap times only ever improve.
//   GET  /v1/top?by=rating|rep|earned|dist&limit=50&me=<id>   the ranking (and your place if you are further
//                     down); rating and rep count careers with a race, earnings and distance everyone
//   GET  /v1/laps?track=<track:class>&limit=25&me=<id>   the fastest laps on one course and class
//   GET  /v1/tracks    the courses with lap times posted
//
// Online racing (room.js, room-core.js: Durable Objects):
//   POST /v1/mp/quick  { cls }            -> { code }  a public room of that class to join (a new one if none)
//   POST /v1/mp/create { cls, public }    -> { code }  a new room (private rooms are joined by their code)
//   GET  /v1/mp/rooms?cls=                -> { rooms }  public rooms with players in them
//   GET  /v1/mp/room/<CODE>/info          -> { room }   a room's class, players and state
//   GET  /v1/mp/room/<CODE>  (WebSocket)  the room: hello, then the lobby and the races (room-core.js)
//
// The game is a browser game that keeps its own save, so the numbers are the game's word: they are
// checked for sense (ranges, wins <= races, lap times, a name filter, a rate limit), not proven.

import { RaceRoom, Lobby } from './room.js';
import { CLASSES } from './room-core.js';

export { RaceRoom, Lobby };

const ORIGINS = [ 'https://wakesplash.camberdad.com' ];
const DEV = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const RANKS = [ 'Rookie', 'Amateur', 'Club Racer', 'Semi-Pro', 'Pro', 'Elite', 'Champion', 'Legend' ];
// a short list of names nobody needs on a family racing game's board (matched inside words too)
const BLOCK = [ 'fuck', 'shit', 'cunt', 'nigg', 'faggot', 'rapist', 'nazi', 'hitler', 'whore', 'slut', 'bitch', 'retard', 'pussy' ];

class HttpError extends Error {

	constructor( status, message ) {

		super( message );
		this.status = status;

	}

}

const fail = ( status, message ) => {

	throw new HttpError( status, message );

};

function json( body, status, headers, maxAge = 0 ) {

	return new Response( JSON.stringify( body ), {
		status,
		headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? `public, max-age=${ maxAge }` : 'no-store' },
	} );

}

async function sha256( s ) {

	const d = await crypto.subtle.digest( 'SHA-256', new TextEncoder().encode( s ) );
	return [ ...new Uint8Array( d ) ].map( ( b ) => b.toString( 16 ).padStart( 2, '0' ) ).join( '' );

}

const int = ( v, lo, hi, what ) => {

	const n = Number( v );
	if ( ! Number.isFinite( n ) || n < lo || n > hi ) fail( 400, `bad ${ what }` );
	return Math.round( n );

};

function cleanName( raw ) {

	const name = String( raw || '' ).normalize( 'NFKC' ).replace( /[^\p{L}\p{N} ._'-]/gu, '' ).replace( /\s+/g, ' ' ).trim().slice( 0, 16 );
	if ( name.length < 2 ) fail( 400, 'Pick a racer name of 2 to 16 letters' );
	const flat = name.toLowerCase().replace( /[^a-z]/g, '' ).replace( /0/g, 'o' );
	if ( BLOCK.some( ( w ) => flat.includes( w ) ) ) fail( 400, 'Pick another racer name' );
	return name;

}

async function submit( req, env ) {

	const text = await req.text();
	if ( text.length > 16384 ) fail( 413, 'too big' );
	let b;
	try {

		b = JSON.parse( text );

	} catch ( e ) {

		fail( 400, 'bad json' );

	}

	if ( ! b || typeof b !== 'object' ) fail( 400, 'bad body' );
	const id = String( b.id || '' );
	const secret = String( b.secret || '' );
	if ( ! /^[0-9a-f-]{36}$/.test( id ) ) fail( 400, 'bad id' );
	if ( ! /^[0-9a-f]{32,64}$/.test( secret ) ) fail( 400, 'bad secret' );
	const name = cleanName( b.name );
	const races = int( b.races, 0, 1e6, 'races' );
	const row = {
		name,
		number: int( b.number ?? 7, 0, 99, 'number' ),
		rank: RANKS.includes( b.rank ) ? b.rank : 'Rookie',
		rep: int( b.rep, 0, 1e7, 'rep' ),
		rating: int( b.rating, 0, 5000, 'rating' ),
		races,
		wins: int( b.wins, 0, races, 'wins' ),
		podiums: int( b.podiums, 0, races, 'podiums' ),
		medals: int( b.medals ?? 0, 0, races, 'medals' ),
		earned: int( b.earned ?? 0, 0, 1e12, 'earned' ),
		dist: int( b.dist ?? 0, 0, 1e10, 'dist' ),
		deliveries: int( b.deliveries ?? 0, 0, 1e6, 'deliveries' ),
	};
	row.peak = Math.max( row.rating, int( b.peak ?? row.rating, 0, 5000, 'peak' ) );
	const laps = [];
	if ( b.laps && typeof b.laps === 'object' ) for ( const [ k, v ] of Object.entries( b.laps ).slice( 0, 300 ) ) {

		const t = Number( v );
		if ( /^[a-z0-9]{1,16}(@r)?:[a-z0-9-]{1,16}$/.test( k ) && Number.isFinite( t ) && t >= 5 && t <= 3600 ) laps.push( [ k, Math.round( t * 1000 ) / 1000 ] );

	}

	const now = Date.now();
	const hash = await sha256( secret );
	const old = await env.DB.prepare( 'SELECT secret, updated FROM players WHERE id = ?' ).bind( id ).first();
	if ( old && old.secret !== hash ) fail( 403, 'That career belongs to someone else' );
	if ( old && now - old.updated < 4000 ) fail( 429, 'Slow down' );
	const stmts = [
		env.DB.prepare( `INSERT INTO players ( id, secret, name, number, rank, rep, rating, peak, races, wins, podiums, medals, created, updated, earned, dist, deliveries )
			VALUES ( ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14, ?15, ?16 )
			ON CONFLICT ( id ) DO UPDATE SET name = ?3, number = ?4, rank = ?5, rep = ?6, rating = ?7, peak = MAX( peak, ?8 ),
				races = ?9, wins = ?10, podiums = ?11, medals = ?12, updated = ?13,
				earned = MAX( earned, ?14 ), dist = MAX( dist, ?15 ), deliveries = MAX( deliveries, ?16 )` )
			.bind( id, hash, row.name, row.number, row.rank, row.rep, row.rating, row.peak, row.races, row.wins, row.podiums, row.medals, now, row.earned, row.dist, row.deliveries ),
		...laps.map( ( [ k, t ] ) => env.DB.prepare( `INSERT INTO laps ( track, player, time, at ) VALUES ( ?1, ?2, ?3, ?4 )
			ON CONFLICT ( track, player ) DO UPDATE SET time = ?3, at = ?4 WHERE ?3 < laps.time` ).bind( k, id, t, now ) ),
	];
	await env.DB.batch( stmts );
	// your place: by rating once you've raced, by earnings before that (a new career, just named)
	const pos = races > 0
		? await env.DB.prepare( `SELECT
			( SELECT COUNT(*) FROM players WHERE races > 0 AND ( rating > ?1 OR ( rating = ?1 AND rep > ?2 ) ) ) + 1 AS position,
			( SELECT COUNT(*) FROM players WHERE races > 0 ) AS total` ).bind( row.rating, row.rep ).first()
		: await env.DB.prepare( `SELECT
			( SELECT COUNT(*) FROM players WHERE earned > ?1 OR ( earned = ?1 AND updated < ?2 ) ) + 1 AS position,
			( SELECT COUNT(*) FROM players ) AS total` ).bind( row.earned, now ).first();
	return { ok: true, name: row.name, position: pos.position, total: pos.total };

}

const COLS = 'id, name, number, rank, rep, rating, peak, races, wins, podiums, medals, updated, earned, dist, deliveries';
// by: [ the tie-break, raced careers only ]
const BOARDS = { rating: [ 'rep', true ], rep: [ 'rating', true ], earned: [ 'rep', false ], dist: [ 'earned', false ] };
const pub = ( r, me ) => {

	const { id, ...rest } = r;
	return me && id === me ? { ...rest, me: true } : rest;

};

async function top( url, env ) {

	const by = BOARDS[ url.searchParams.get( 'by' ) ] ? url.searchParams.get( 'by' ) : 'rating';
	const [ other, raced ] = BOARDS[ by ];
	const where = raced ? 'races > 0' : '1 = 1';
	const limit = Math.max( 1, Math.min( 100, Number( url.searchParams.get( 'limit' ) ) || 50 ) );
	const me = url.searchParams.get( 'me' ) || '';
	const { results } = await env.DB.prepare( `SELECT ${ COLS } FROM players WHERE ${ where } ORDER BY ${ by } DESC, ${ other } DESC, updated ASC LIMIT ?` ).bind( limit ).all();
	const rows = results.map( ( r, i ) => ( { position: i + 1, ...pub( r, me ) } ) );
	const total = ( await env.DB.prepare( `SELECT COUNT(*) AS n FROM players WHERE ${ where }` ).first() ).n;
	let you = null;
	if ( me && ! rows.some( ( r ) => r.me ) ) {

		const m = await env.DB.prepare( `SELECT ${ COLS } FROM players WHERE id = ? AND ${ where }` ).bind( me ).first();
		if ( m ) {

			const p = await env.DB.prepare( `SELECT COUNT(*) + 1 AS p FROM players WHERE ${ where } AND ( ${ by } > ?1 OR ( ${ by } = ?1 AND ${ other } > ?2 ) )` ).bind( m[ by ], m[ other ] ).first();
			you = { position: p.p, ...pub( m, me ) };

		}

	}

	return { by, total, rows, you };

}

async function laps( url, env ) {

	const track = url.searchParams.get( 'track' ) || '';
	if ( ! /^[a-z0-9]{1,16}(@r)?:[a-z0-9-]{1,16}$/.test( track ) ) fail( 400, 'bad track' );
	const limit = Math.max( 1, Math.min( 100, Number( url.searchParams.get( 'limit' ) ) || 25 ) );
	const me = url.searchParams.get( 'me' ) || '';
	const sel = `SELECT p.id AS id, p.name AS name, p.number AS number, p.rank AS rank, l.time AS time, l.at AS at FROM laps l JOIN players p ON p.id = l.player WHERE l.track = ?`;
	const { results } = await env.DB.prepare( `${ sel } ORDER BY l.time ASC, l.at ASC LIMIT ?` ).bind( track, limit ).all();
	const rows = results.map( ( r, i ) => ( { position: i + 1, ...pub( r, me ) } ) );
	let you = null;
	if ( me && ! rows.some( ( r ) => r.me ) ) {

		const m = await env.DB.prepare( `${ sel } AND l.player = ?` ).bind( track, me ).first();
		if ( m ) {

			const p = await env.DB.prepare( 'SELECT COUNT(*) + 1 AS p FROM laps WHERE track = ? AND time < ?' ).bind( track, m.time ).first();
			you = { position: p.p, ...pub( m, me ) };

		}

	}

	return { track, rows, you };

}

// ---------------------------------------------------------------- online racing

const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 / O, 1 / I
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

function newCode() {

	const b = crypto.getRandomValues( new Uint8Array( 5 ) );
	return [ ...b ].map( ( x ) => CODE_CH[ x % CODE_CH.length ] ).join( '' );

}

async function body( req ) {

	const text = await req.text();
	if ( text.length > 1024 ) fail( 413, 'too big' );
	try {

		return JSON.parse( text || '{}' );

	} catch {

		fail( 400, 'bad json' );

	}

}

const roomStub = ( env, code ) => env.ROOMS.get( env.ROOMS.idFromName( code ) );
const lobby = ( env ) => env.LOBBY.get( env.LOBBY.idFromName( 'lobby' ) );

async function mpCreate( env, cls, isPublic ) {

	if ( ! CLASSES.includes( cls ) ) fail( 400, 'bad class' );
	for ( let i = 0; i < 6; i ++ ) {

		const code = newCode();
		const r = await roomStub( env, code ).fetch( 'https://room/init', { method: 'POST', body: JSON.stringify( { code, cls, public: isPublic } ) } );
		if ( r.ok ) return { code, cls, public: isPublic };

	}

	fail( 503, 'no room free, try again' );

}

async function mpQuick( env, cls ) {

	if ( ! CLASSES.includes( cls ) ) fail( 400, 'bad class' );
	const r = await ( await lobby( env ).fetch( `https://lobby/quick?cls=${ cls }` ) ).json();
	if ( r.code ) return { code: r.code, cls, public: true, joined: true };
	return mpCreate( env, cls, true );

}

async function tracks( env ) {

	const { results } = await env.DB.prepare( 'SELECT track, COUNT(*) AS n, MIN( time ) AS best FROM laps GROUP BY track ORDER BY n DESC' ).all();
	return { tracks: results };

}

export default {

	async fetch( req, env ) {

		const url = new URL( req.url );
		const origin = req.headers.get( 'Origin' ) || '';
		const cors = {
			'Access-Control-Allow-Origin': ORIGINS.includes( origin ) || DEV.test( origin ) ? origin : ORIGINS[ 0 ],
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type',
			'Access-Control-Max-Age': '86400',
			Vary: 'Origin',
		};
		if ( req.method === 'OPTIONS' ) return new Response( null, { status: 204, headers: cors } );
		try {

			const p = url.pathname;
			if ( p === '/v1/submit' && req.method === 'POST' ) return json( await submit( req, env ), 200, cors );
			// online racing
			if ( p.startsWith( '/v1/mp/' ) ) {

				if ( p === '/v1/mp/quick' && req.method === 'POST' ) return json( await mpQuick( env, ( await body( req ) ).cls ), 200, cors );
				if ( p === '/v1/mp/create' && req.method === 'POST' ) {

					const b = await body( req );
					return json( await mpCreate( env, b.cls, !! b.public ), 200, cors );

				}

				if ( p === '/v1/mp/rooms' && req.method === 'GET' ) {

					const cls = url.searchParams.get( 'cls' ) || '';
					const r = await lobby( env ).fetch( `https://lobby/list?cls=${ CLASSES.includes( cls ) ? cls : '' }` );
					return json( await r.json(), 200, cors );

				}

				const m = p.match( /^\/v1\/mp\/room\/([A-Za-z0-9]{5})(\/info)?$/ );
				if ( m && req.method === 'GET' ) {

					const code = m[ 1 ].toUpperCase();
					if ( ! CODE_RE.test( code ) ) fail( 404, 'No room with that code' );
					if ( m[ 2 ] ) {

						const r = await roomStub( env, code ).fetch( 'https://room/info' );
						return json( await r.json(), r.status, cors );

					}

					// a browser on another site can't open the room (scripts elsewhere send no Origin)
					if ( origin && ! ORIGINS.includes( origin ) && ! DEV.test( origin ) ) fail( 403, 'not from here' );
					if ( req.headers.get( 'Upgrade' ) !== 'websocket' ) fail( 426, 'expected a websocket' );
					return roomStub( env, code ).fetch( req );

				}

				fail( 404, 'not found' );

			}

			if ( req.method === 'GET' ) {

				if ( p === '/v1/top' ) return json( await top( url, env ), 200, cors, url.searchParams.get( 'me' ) ? 0 : 15 );
				if ( p === '/v1/laps' ) return json( await laps( url, env ), 200, cors, url.searchParams.get( 'me' ) ? 0 : 15 );
				if ( p === '/v1/tracks' ) return json( await tracks( env ), 200, cors, 30 );
				if ( p === '/' || p === '/v1/health' ) return json( { ok: true, service: 'wakesplash-leaderboard' }, 200, cors );

			}

			return json( { error: 'not found' }, 404, cors );

		} catch ( e ) {

			if ( e instanceof HttpError ) return json( { error: e.message }, e.status, cors );
			console.error( e );
			return json( { error: 'server error' }, 500, cors );

		}

	},

};
