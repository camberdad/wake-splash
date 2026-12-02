// The career save (no browser: an in-memory localStorage): results, rank, rating, backup, save codes.
import { RaceState } from '../src/race/RaceState.js';
const mem = new Map();
globalThis.localStorage = { getItem: ( k ) => mem.has( k ) ? mem.get( k ) : null, setItem: ( k, v ) => mem.set( k, String( v ) ), removeItem: ( k ) => mem.delete( k ) };
let fails = 0;
const ok = ( c, m ) => { if ( ! c ) fails ++; console.log( ( c ? 'ok   ' : 'FAIL ' ) + m ); };
const s = new RaceState().load();
s.name = 'Tester';
const r = s.recordResult( { eventId: 'rec-bay', eventName: 'Harbour Sprint Cup', place: 1, prize: 3000, time: 120, bestLap: 38, trackKey: 'bay:pwc-rec', field: 6, cls: 'pwc-rec', opponents: [ 0.3, 0.35, 0.4, 0.35, 0.3 ] } );
ok( s.money === 7000 && r.repGain > 0 && r.ratingDelta > 0 && r.firstWin && r.lapRecord, `a win pays, earns rep (+${ r.repGain }) and rating (+${ r.ratingDelta })` );
const again = new RaceState().load();
ok( again.money === 7000 && again.rep === s.rep && again.rating === s.rating && again.history.length === 1 && again.events[ 'rec-bay' ].wins === 1, 'a new session loads the same career' );
mem.set( 'wakesplash.save.v1', '{ broken' );
const rescued = new RaceState().load();
ok( rescued.name === 'Tester', 'a damaged save falls back to the backup' );
const code = s.exportCode();
mem.clear();
const other = new RaceState().load();
ok( other.money === 4000, 'a fresh browser starts a new career' );
other.importCode( code );
ok( other.money === 7000 && other.name === 'Tester' && new RaceState().load().rating === s.rating, `a save code (${ code.length } chars) restores the career` );
let threw = false;
try { other.importCode( 'nonsense' ); } catch ( e ) { threw = true; }
ok( threw && other.money === 7000, 'a bad code is refused and changes nothing' );
let msg = '';
try { other.importCode( 'WS1.garbage' ); } catch ( e ) { msg = e.message; }
ok( /damaged/.test( msg ) && other.money === 7000, `a truncated code says so ("${ msg }")` );
ok( /^[0-9a-f-]{36}$/.test( s.online.id ) && /^[0-9a-f]{32}$/.test( s.online.secret ) && other.online.id === s.online.id && other.online.secret === s.online.secret,
	'the leaderboard identity is kept, and the save code carries it to another device' );
ok( new RaceState().online.id !== s.online.id, 'a new career gets its own leaderboard identity' );
const pod = other.stats.podiums;
other.recordResult( { eventId: 'rec-duel', place: 2, prize: 600, field: 2, cls: 'pwc-rec', format: 'duel', opponents: [ 0.78 ] } );
ok( other.stats.podiums === pod, 'losing a two-way duel is not a podium' );
const lose = new RaceState().load().recordResult( { eventId: 'rec-bay', place: 6, prize: 250, field: 6, cls: 'pwc-rec', opponents: [ 0.3, 0.35, 0.4, 0.35, 0.3 ] } );
ok( lose.ratingDelta < 0, `last place costs rating (${ lose.ratingDelta })` );
process.exit( fails ? 1 : 0 );
