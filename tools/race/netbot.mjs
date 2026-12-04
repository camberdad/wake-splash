// A scripted online racer for testing (against a local worker: `npx wrangler dev --config worker/wrangler.toml`):
//
//   node tools/race/netbot.mjs <CODE | quick> [api] [class] [craft]
//
// joins the room, says it's ready (as host: sets a one-lap Harbour Bay and starts once everyone else is
// ready), and on each start drives the course (along its line at a steady pace) reporting where it is as
// a game would; pings as a game does; logs the room, the finishes and the results.
import { TerrainData } from '../../src/world/TerrainData.js';
import { TRACKS } from '../../src/race/Tracks.js';
import { CoursePath } from '../../src/race/Course.js';
import { VEHICLES } from '../../src/race/Vehicles.js';

const [ codeArg = 'quick', API = 'http://127.0.0.1:8787', cls = 'pwc-rec', craft = 'sprite' ] = process.argv.slice( 2 );
const td = new TerrainData();
let code = codeArg.toUpperCase();
if ( code === 'QUICK' ) code = ( await ( await fetch( API + '/v1/mp/quick', { method: 'POST', body: JSON.stringify( { cls } ) } ) ).json() ).code;
console.log( 'room', code );
const ws = new WebSocket( API.replace( /^http/, 'ws' ) + '/v1/mp/room/' + code );
let offset = 0, you = null, readySent = false, run = null;
const send = ( m ) => ws.readyState === 1 && ws.send( JSON.stringify( m ) );
setInterval( () => send( { t: 'ping', c: Date.now() } ), 2000 );
ws.onopen = () => send( { t: 'hello', name: 'Bot Ben', number: 42, cls, craft, livery: { a: 0xff7a00, b: 0x101010, c: 0xffffff, d: 0x222222, style: 2, gloss: 1 } } );
ws.onclose = ( e ) => {

	console.log( 'closed', e.code, e.reason );
	process.exit( 0 );

};

ws.onmessage = ( e ) => {

	const m = JSON.parse( e.data );
	if ( m.t === 'welcome' ) {

		you = m.you;
		offset = m.now - Date.now();
		console.log( 'joined as', you, 'players', m.room.players.map( ( p ) => p.name ).join( ', ' ) );

	}

	if ( m.t === 'room' ) {

		const me = m.room.players.find( ( p ) => p.id === you );
		if ( m.room.state === 'lobby' && m.room.host === you ) {

			if ( m.room.settings.track !== 'bay' || m.room.settings.laps !== 1 ) send( { t: 'set', track: 'bay', laps: 1 } );
			else if ( m.room.players.length > 1 && m.room.players.every( ( p ) => p.id === you || p.ready ) ) send( { t: 'start' } );

		} else if ( m.room.state === 'lobby' && me && ! me.ready ) {

			send( { t: 'ready', on: true } );
			if ( ! readySent ) console.log( 'ready; course', m.room.settings.track, 'laps', m.room.settings.laps );
			readySent = true;

		}

	}

	if ( m.t === 'start' ) startRun( m );
	if ( m.t === 'finish' ) console.log( 'finish', m.id === you ? '(me)' : m.id, m.time.toFixed( 2 ) );
	if ( m.t === 'results' ) {

		console.log( 'RESULTS', m.order.map( ( r, i ) => `${ i + 1 }. ${ r.name } ${ r.dnf ? 'DNF' : r.time.toFixed( 2 ) }` ).join( ' | ' ) );
		if ( run ) clearInterval( run );
		run = null;

	}

	if ( m.t === 'error' ) console.log( 'error', m.msg );

};

function startRun( m ) {

	const S = m.settings, track = TRACKS[ S.track ];
	const path = new CoursePath( track, td, { reverse: !! S.reverse } );
	const n = m.racers.length, me = m.racers.findIndex( ( r ) => r.id === you );
	const L = Math.max( 3.3, ...m.racers.map( ( r ) => ( VEHICLES[ r.craft ] || VEHICLES.sprite ).hull.L ) );
	const grid = path.grid( n, Math.max( 9, L * 1.8 ), track.drag ? Math.max( 2, n ) : L > 7 ? 2 : 3 );
	const slot = grid[ me ];
	const pr = path.project( slot.x, slot.z );
	const s0 = path.loop && pr.s > path.length / 2 ? pr.s - path.length : pr.s;
	const laps = ! path.loop ? 1 : ( S.laps || track.laps );
	const end = laps * path.length;
	console.log( `start: ${ track.name }, ${ laps } laps (${ ( end / 1000 ).toFixed( 2 ) } km), grid slot ${ me + 1 } of ${ n }, lights in ${ ( ( m.startAt - m.now ) / 1000 ).toFixed( 1 ) } s` );
	let s = s0, u = 0, last = Date.now(), done = false;
	if ( run ) clearInterval( run );
	run = setInterval( () => {

		const now = Date.now(), dt = ( now - last ) / 1000;
		last = now;
		const rt = ( now + offset - m.startAt ) / 1000;
		if ( rt < 0 ) return;
		u = Math.min( 17, u + 6 * dt ); // ~38 mph
		s += u * dt;
		const p = path.at( s );
		const lat = pr.lat * Math.max( 0, 1 - ( s - s0 ) / 200 );
		send( { t: 'st', rt, x: p.x + p.nx * lat, z: p.z + p.nz * lat, yaw: Math.atan2( p.tx, p.tz ), u, thr: 1, str: 0, rpm: 0.9, prog: s, lap: Math.max( 0, Math.floor( s / path.length ) ) } );
		if ( ! done && s >= end ) {

			done = true;
			send( { t: 'finish', time: rt, penalty: 0 } );

		}

	}, 125 );

}
