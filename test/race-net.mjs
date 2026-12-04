// Online racing: a race room's rules (worker/src/room-core.js), no sockets
import { RoomCore, MAX, START_DELAY, FINISH_WAIT, cleanName } from '../worker/src/room-core.js';

let fails = 0;
const ok = ( c, m ) => {

	console.log( `${ c ? 'ok  ' : 'FAIL' } ${ m }` );
	if ( ! c ) fails ++;

};

const to = ( out, id ) => out.filter( ( o ) => o.to === '*' || o.to === id || ( o.to[ 0 ] === '!' && o.to.slice( 1 ) !== id ) ).map( ( o ) => o.msg );
const hello = ( name, extra = {} ) => ( { t: 'hello', name, number: 7, cls: 'sport', craft: 'bass', livery: { a: 0xff0000 }, ...extra } );

let T = 1e6;
const R = new RoomCore( 'ABCDE', { cls: 'sport', now: T } );

// joining: a name, the room's class, room for one more
ok( R.join( 'x', hello( '!' ) ).error && R.join( 'x', hello( 'Ann', { cls: 'rec' } ) ).error, 'refuses a bad name and a craft of another class' );
const a = R.join( 'a', hello( '  Ann  ' ), T );
ok( a.ok && R.host === 'a' && to( a.out, 'a' )[ 0 ].t === 'welcome' && R.players.get( 'a' ).name === 'Ann', 'the first in is the host, welcomed, name trimmed' );
const b = R.join( 'b', hello( 'Ben' ), T + 1 );
ok( b.ok && to( b.out, 'a' ).some( ( m ) => m.t === 'room' && m.room.players.length === 2 ), 'the others hear of a new player' );
ok( cleanName( 'Dev Tester' ) === 'Dev Tester' && cleanName( 'shithead' ) === null, 'names filtered as the leaderboard does' );

// the host picks the course; only the host
ok( ! R.message( 'b', { t: 'set', track: 'bay' } ).length && R.settings.track === null, 'only the host sets the course' );
R.message( 'a', { t: 'set', track: 'bay', laps: 2 } );
ok( R.settings.track === 'bay' && R.settings.laps === 2, 'host sets course and laps' );
let out = R.message( 'a', { t: 'start' }, T );
ok( to( out, 'a' )[ 0 ].t === 'error' && R.state === 'lobby', "can't start until the others are ready" );
R.message( 'b', { t: 'ready', on: true } );
out = R.message( 'a', { t: 'start' }, T );
const st = to( out, 'b' ).find( ( m ) => m.t === 'start' );
ok( R.state === 'racing' && st && st.startAt === T + START_DELAY && st.racers.length === 2 && st.settings.track === 'bay', 'start: everyone races, lights out a few seconds on' );

// a late joiner waits for the next race
const c = R.join( 'c', hello( 'Cal' ), T + 100 );
ok( c.ok && ! R.players.get( 'c' ).racing, 'a late joiner waits for the next race' );
ok( ! R.message( 'c', { t: 'st', x: 1 } ).length, "a waiting player's position isn't relayed" );

// positions relayed to the others, tagged
out = R.message( 'a', { t: 'st', x: 10, z: 20, yaw: 1, u: 30, prog: 500, lap: 0, junk: 'x' }, T + START_DELAY + 5000 );
ok( out.length === 1 && out[ 0 ].to === '!a' && out[ 0 ].msg.id === 'a' && out[ 0 ].msg.x === 10 && out[ 0 ].msg.junk === undefined, 'positions go to the others, numbers only' );
R.message( 'b', { t: 'st', prog: 400 }, T + START_DELAY + 5000 );

// finishing: a time can't beat the server's clock by more than a little
out = R.message( 'a', { t: 'finish', time: 5, penalty: 3 }, T + START_DELAY + 60000 );
const fa = to( out, 'b' ).find( ( m ) => m.t === 'finish' );
ok( fa && fa.time >= 58 && R.state === 'racing', `a claimed 5 s finish is held to the server's clock (${ fa && fa.time } s)` );
// Ben drops out of the race before finishing: the race ends (everyone's home or gone)
out = R.leave( 'b', T + START_DELAY + 61000 );
const res = to( out, 'a' ).find( ( m ) => m.t === 'results' );
ok( res && res.order.length === 2 && res.order[ 0 ].id === 'a' && res.order[ 1 ].dnf && res.order[ 1 ].name === 'Ben', 'results: the finisher, then the one who left (named, DNF)' );
ok( R.state === 'lobby' && ! R.players.get( 'a' ).ready && R.players.get( 'c' ), 'back to the lobby, ready cleared, the late joiner still here' );

// the host leaves: the next oldest takes over
R.leave( 'a', T + 70000 );
ok( R.host === 'c', 'host passes to the next oldest' );

// a race nobody finishes: called FINISH_WAIT after the first finisher, the rest by how far they got
const Q = new RoomCore( 'QQQQQ', { cls: 'sport', now: T } );
for ( const [ i, n ] of [ 'Ann', 'Ben', 'Cal' ].entries() ) Q.join( 'p' + i, hello( n ), T + i );
Q.message( 'p1', { t: 'ready', on: true } );
Q.message( 'p2', { t: 'ready', on: true } );
Q.message( 'p0', { t: 'set', track: 'bay' } );
Q.message( 'p1', { t: 'ready', on: true } );
Q.message( 'p2', { t: 'ready', on: true } );
Q.message( 'p0', { t: 'start' }, T );
const t0 = Q.race.startAt;
Q.message( 'p1', { t: 'st', prog: 900 }, t0 + 1000 );
Q.message( 'p2', { t: 'st', prog: 300 }, t0 + 1000 );
Q.message( 'p0', { t: 'finish', time: 90 }, t0 + 90000 );
const alive = ( t ) => {

	Q.message( 'p1', { t: 'st', prog: 900 }, t );
	Q.message( 'p2', { t: 'st', prog: 300 }, t );

};
alive( t0 + 90000 + FINISH_WAIT - 1000 );
ok( ! Q.tick( t0 + 90000 + FINISH_WAIT - 1000 ).some( ( o ) => o.msg && o.msg.t === 'results' ), 'still waiting for the others within the time' );
alive( t0 + 90000 + FINISH_WAIT + 1000 );
const qr = Q.tick( t0 + 90000 + FINISH_WAIT + 1000 ).map( ( o ) => o.msg ).find( ( m ) => m && m.t === 'results' );
ok( qr && qr.order.map( ( r ) => r.name ).join() === 'Ann,Ben,Cal' && qr.order[ 1 ].dnf, 'called in after the wait: the rest by how far they got' );

// full room; a quiet player dropped
const F = new RoomCore( 'FFFFF', { cls: 'sport', now: T } );
for ( let i = 0; i < MAX; i ++ ) F.join( 'f' + i, hello( 'Racer ' + i ), T );
ok( F.join( 'z', hello( 'Zed' ), T ).error === 'The room is full', `a room holds ${ MAX }` );
F.message( 'f0', { t: 'ping', c: 1 }, T + 50000 );
const dropped = F.tick( T + 50000 ).filter( ( o ) => o.drop ).length;
ok( dropped === MAX - 1 && F.count === 1, 'players silent for 45 s are dropped' );

process.exit( fails ? 1 : 0 );
