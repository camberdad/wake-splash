// The career save (no browser: an in-memory localStorage): results, rank, rating, backup, save codes.
import { RaceState } from '../src/race/RaceState.js';
import { SERIES_BY_ID, seriesRoster, SPONSOR_BY_ID } from '../src/race/Career.js';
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

// a championship: a season against the same field, points every round, the purse and trophy at the end
const c = new RaceState();
const x = SERIES_BY_ID[ 'harbour-rec' ];
const ros = seriesRoster( x, c.number );
c.seriesStart( x.id, ros );
const names = ros.map( ( r ) => r.name );
let last = null;
for ( let i = 0; i < x.rounds.length; i ++ ) last = c.seriesRecord( x.id, i === 1 ? [ names[ 0 ], '__you', ...names.slice( 1 ) ] : [ '__you', ...names ] );
const money0 = 4000;
ok( last.final && last.final.pos === 1 && c.series[ x.id ].points.__you === 25 * 3 + 18 && c.trophies[ x.id ] === 1 && c.money === money0 + x.purse[ 0 ] && c.stats.titles === 1,
	`a season won: ${ c.series[ x.id ].points.__you } pts, the title, ${ x.purse[ 0 ] } purse and the trophy` );
ok( c.seriesRecord( x.id, [ '__you' ] ) === null, 'a finished season takes no more rounds' );
c.save();
const reload = new RaceState().load();
ok( reload.series[ x.id ] && reload.series[ x.id ].done && reload.trophies[ x.id ] === 1, 'championships and trophies are saved' );

// a sponsor: the signing fee, bonuses for their goals, the target's bonus, the contract's end
const d = new RaceState();
ok( ! d.signSponsor( 'thunderoil' ), 'a sponsor out of your rank will not sign' );
const sp0 = SPONSOR_BY_ID.saltspray;
ok( d.signSponsor( 'saltspray' ) && d.money === 4000 + sp0.sign && ! d.signSponsor( 'harbourfuel' ), 'sign one sponsor (the fee paid), one at a time' );
const r1 = d.sponsorResult( { cls: 'pwc-rec', format: 'circuit', place: 1, field: 6, first: 3000 } );
ok( r1.pay === 750 + 750 && d.sponsor.left === 5, `a win pays their goals (${ r1.pay })` );
const r2 = d.sponsorResult( { cls: 'pwc-rec', format: 'circuit', place: 3, field: 6, first: 3000 } );
ok( r2.bonus === sp0.target.bonus && r2.pay === 750 + sp0.target.bonus, 'the second podium hits the target: its bonus' );
for ( let i = 0; i < 4; i ++ ) d.sponsorResult( { cls: 'pwc-rec', format: 'circuit', place: 6, field: 6, first: 3000 } );
ok( d.sponsor === null && d.sponsorsDone.saltspray === 1, 'the contract ends after its races' );
d.rep = 300;
d.signSponsor( 'kestrel' );
ok( d.sponsorResult( { cls: 'sport', format: 'circuit', place: 1, field: 6, first: 30000 } ) === null && d.sponsor.left === 8, 'a jet ski sponsor ignores boat races' );


// riding in the sponsor's zone: pay per km, the 5 km bonus, each speed bonus once; switching contracts
const e = new RaceState();
e.signSponsor( 'saltspray' );
const ride = SPONSOR_BY_ID.saltspray.ride;
const m0 = e.money;
let got = 0;
const evs = [];
for ( let i = 0; i < 520; i ++ ) {

	const r = e.sponsorRide( 10, 40, 'pwc-rec' );
	got += r.pay;
	evs.push( ...r.events );

}

ok( e.money - m0 === got && got === Math.round( 52 * ride.km / 10 ) + ride.every + ride.speeds[ 0 ][ 1 ] && evs.length === 2, `5.2 km in the zone at 40 mph pays $${ got } (per km, the 5 km bonus, the 35 mph bonus once)` );
ok( e.sponsorRide( 50, 5, 'pwc-rec' ).pay === 0, 'idling in the zone pays nothing' );
e.rep = 300;
ok( e.switchSponsor( 'kestrel' ) && e.sponsor.id === 'kestrel' && e.sponsorRide( 100, 70, 'sport' ) === null, 'switch sponsors; a jet ski sponsor pays nothing for a boat in their zone' );
// a delivery
const before = e.money;
e.recordDelivery( { ok: true, pay: 2400, km: 1.8 } );
e.recordDelivery( { ok: false, km: 0.6 } );
ok( e.money === before + 2400 && e.deliveries.done === 1 && e.deliveries.failed === 1 && new RaceState().load().deliveries.done === 1, 'deliveries pay, count and save' );

// v1.8: the Thunderbolt hydroplane left the dealership: an owner's save gets the super cat, paint kept
{
	const old = new RaceState().fromJSON( { money: 10, garage: { sprite: {}, thunder: { livery: { a: 0x123456, style: 2 }, upgrades: { engine: 2 } } }, selected: 'thunder' } );
	ok( old.garage.supercat && ! old.garage.thunder && old.selected === 'supercat' && old.garage.supercat.livery.a === 0x123456 && old.garage.supercat.upgrades.engine === 2 && old.garage.sprite,
		'a saved Thunderbolt becomes the Stiletto super cat, with its paint, parts and selection' );
	const both = new RaceState().fromJSON( { garage: { thunder: { livery: { a: 1 } }, supercat: { livery: { a: 2 } } }, selected: 'supercat' } );
	ok( both.garage.supercat.livery.a === 2 && Object.keys( both.garage ).length === 1, 'an owner of both keeps their own super cat' );
}

process.exit( fails ? 1 : 0 );
