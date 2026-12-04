import { VEHICLES } from './Vehicles.js';
import { UPGRADES, defaultUpgrades, upgradeCost, upgradeAllowed } from './Upgrades.js';
import { rankFor, CLASS_REP } from './Events.js';
import { SERIES_BY_ID, SERIES_POINTS, seriesStandings, SPONSOR_BY_ID, sponsorCovers, RIDE_EVERY_KM, RIDE_MIN_MPH } from './Career.js';

const newRide = () => ( { m: 0, paid: 0, every: 0, speeds: [], earned: 0 } );

// The career save: money, the garage (each craft's own upgrades and paint), the craft in use, event
// results, lap records, your rank (reputation), your racing rating, stats by class and your recent races.
// Kept in localStorage (it never leaves the browser), written after every change, with the previous
// save kept as a backup (a damaged save falls back to it). exportCode() / importCode() move a career to
// another browser or device. online: the career's leaderboard identity (an id and a secret, made here; the
// save code carries it, so a career moved to another device keeps its place on the board) and whether
// you have joined the online leaderboard (src/race/Leaderboard.js). series: your championships (the round
// you're on, the field you race, everyone's points); sponsor: your contract; trophies: the best finish in
// each championship you've completed (Career.js).

const KEY = 'wakesplash.save.v1';
const BACKUP = KEY + '.bak';
export const START_RATING = 1000;
export const START_MONEY = 4000;
export const START_CRAFT = 'sprite';
// craft that left the dealership, and what an owner's save gets in their place (same class, kept paint)
export const RETIRED = { thunder: 'supercat' };
const current = ( id ) => RETIRED[ id ] || id;

function storage() {

	try {

		return typeof localStorage !== 'undefined' ? localStorage : null;

	} catch ( e ) {

		return null;

	}

}

// a new leaderboard identity: a random id, and a secret only this career knows
export function newIdentity() {

	const c = typeof crypto !== 'undefined' ? crypto : null;
	const bytes = new Uint8Array( 16 );
	if ( c && c.getRandomValues ) c.getRandomValues( bytes );
	else for ( let i = 0; i < 16; i ++ ) bytes[ i ] = Math.floor( Math.random() * 256 );
	const hex = [ ...bytes ].map( ( b ) => b.toString( 16 ).padStart( 2, '0' ) ).join( '' );
	const id = c && c.randomUUID ? c.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace( /x/g, () => Math.floor( Math.random() * 16 ).toString( 16 ) );
	return { id, secret: hex, joined: false };

}

export function defaultLivery( id ) {

	return { ...( VEHICLES[ id ].livery || { a: 0xf2f2f2, b: 0x1060d0, c: 0x101010, d: 0x111111, style: 1, gloss: 1 } ) };

}

export class RaceState {

	constructor() {

		this.reset();
		this._listeners = [];

	}

	reset() {

		this.money = START_MONEY;
		this.garage = { [ START_CRAFT ]: { upgrades: defaultUpgrades(), livery: defaultLivery( START_CRAFT ) } };
		this.selected = START_CRAFT;
		this.name = '';
		this.number = 7;
		this.rep = 0;
		this.events = {};
		this.records = {};
		this.stats = { races: 0, wins: 0, podiums: 0, earned: 0, distance: 0, medals: 0 };
		this.byClass = {};
		this.history = [];
		this.rating = START_RATING;
		this.peakRating = START_RATING;
		this.settings = { units: 'mph', camera: 'chase', difficulty: 'normal' };
		this.created = Date.now();
		this.lastSaved = 0;
		this.online = newIdentity();
		this.series = {};
		this.sponsor = null;
		this.sponsorsDone = {};
		this.trophies = {};
		this.deliveries = { done: 0, failed: 0, earned: 0, best: 0, km: 0 };
		this.net = { races: 0, wins: 0, podiums: 0, earned: 0 }; // online races

	}

	get rank() {

		return rankFor( this.rep );

	}

	// the selected craft id straight from storage (App reads it before the game exists)
	static peekSelected() {

		try {

			const s = storage();
			const d = s && JSON.parse( s.getItem( KEY ) || 'null' );
			const sel = d && current( d.selected );
			if ( sel && VEHICLES[ sel ] && d.garage && ( d.garage[ d.selected ] || d.garage[ sel ] ) ) return sel;

		} catch ( e ) { /* fresh start */ }

		return START_CRAFT;

	}

	load() {

		const s = storage();
		if ( ! s ) return this;
		for ( const key of [ KEY, BACKUP ] ) {

			try {

				const d = JSON.parse( s.getItem( key ) || 'null' );
				if ( ! d ) continue;
				this.fromJSON( d );
				if ( key === BACKUP ) console.warn( 'the save was damaged: restored the backup' );
				return this;

			} catch ( e ) {

				console.warn( 'save unreadable (' + key + ')', e );

			}

		}

		return this;

	}

	fromJSON( d ) {

		this.reset();
		this.money = Number.isFinite( d.money ) ? d.money : START_MONEY;
		this.garage = {};
		for ( const [ old, g ] of Object.entries( d.garage || {} ) ) {

			const id = current( old );
			if ( ! VEHICLES[ id ] || ( id !== old && d.garage[ id ] ) ) continue;
			this.garage[ id ] = { upgrades: { ...defaultUpgrades(), ...( g.upgrades || {} ) }, livery: { ...defaultLivery( id ), ...( g.livery || {} ) } };

		}

		if ( ! Object.keys( this.garage ).length ) this.garage[ START_CRAFT ] = { upgrades: defaultUpgrades(), livery: defaultLivery( START_CRAFT ) };
		this.selected = this.garage[ current( d.selected ) ] ? current( d.selected ) : Object.keys( this.garage )[ 0 ];
		this.name = d.name || '';
		this.number = d.number || 7;
		this.rep = d.rep || 0;
		this.events = d.events || {};
		this.records = d.records || {};
		this.stats = { ...this.stats, ...( d.stats || {} ) };
		this.byClass = d.byClass || {};
		this.history = Array.isArray( d.history ) ? d.history.slice( 0, 30 ) : [];
		this.rating = Number.isFinite( d.rating ) ? d.rating : START_RATING;
		this.peakRating = Math.max( this.rating, d.peakRating || 0 );
		this.settings = { ...this.settings, ...( d.settings || {} ) };
		this.created = d.created || Date.now();
		this.lastSaved = d.lastSaved || 0;
		const o = d.online;
		if ( o && /^[0-9a-f-]{36}$/.test( o.id ) && /^[0-9a-f]{32,64}$/.test( o.secret ) ) this.online = { id: o.id, secret: o.secret, joined: !! o.joined };
		this.series = {};
		for ( const [ id, p ] of Object.entries( d.series || {} ) ) if ( SERIES_BY_ID[ id ] && p && Array.isArray( p.roster ) && p.points ) this.series[ id ] = { places: {}, ...p };
		this.sponsor = d.sponsor && SPONSOR_BY_ID[ d.sponsor.id ] ? d.sponsor : null;
		this.sponsorsDone = d.sponsorsDone || {};
		this.trophies = d.trophies || {};
		this.deliveries = { ...this.deliveries, ...( d.deliveries || {} ) };
		this.net = { ...this.net, ...( d.net || {} ) };
		return this;

	}

	toJSON() {

		return {
			v: 3, money: this.money, garage: this.garage, selected: this.selected, name: this.name, number: this.number,
			rep: this.rep, events: this.events, records: this.records, stats: this.stats, byClass: this.byClass,
			history: this.history, rating: this.rating, peakRating: this.peakRating, settings: this.settings,
			created: this.created, lastSaved: this.lastSaved, online: this.online,
			series: this.series, sponsor: this.sponsor, sponsorsDone: this.sponsorsDone, trophies: this.trophies,
			deliveries: this.deliveries, net: this.net,
		};

	}

	save() {

		const s = storage();
		this.lastSaved = Date.now();
		if ( s ) try {

			// written twice: if one copy is ever damaged (a crash mid-write, a browser cleanup), the other loads
			const json = JSON.stringify( this.toJSON() );
			s.setItem( KEY, json );
			s.setItem( BACKUP, json );

		} catch ( e ) { /* full or blocked: play on */ }

		this._dirty = false;
		for ( const f of this._listeners ) f( this );

	}

	// a career as a code you can paste into another browser (Settings: back up / restore)
	exportCode() {

		const bytes = new TextEncoder().encode( JSON.stringify( this.toJSON() ) );
		let bin = '';
		for ( const b of bytes ) bin += String.fromCharCode( b );
		return 'WS1.' + btoa( bin );

	}

	importCode( code ) {

		const c = String( code || '' ).trim().replace( /\s+/g, '' );
		if ( ! c.startsWith( 'WS1.' ) ) throw new Error( 'That is not a Wake Splash save code' );
		let d = null;
		try {

			const bin = atob( c.slice( 4 ) );
			const bytes = Uint8Array.from( bin, ( ch ) => ch.charCodeAt( 0 ) );
			d = JSON.parse( new TextDecoder().decode( bytes ) );

		} catch ( e ) { /* reported below */ }

		if ( ! d || typeof d !== 'object' || ! d.garage ) throw new Error( 'The save code is damaged (copy all of it)' );
		this.fromJSON( d );
		this.save();
		return this;

	}

	onChange( f ) {

		this._listeners.push( f );

	}

	owns( id ) {

		return !! this.garage[ id ];

	}

	craft( id = this.selected ) {

		return this.garage[ id ];

	}

	buyVehicle( id ) {

		const def = VEHICLES[ id ];
		if ( ! def || this.owns( id ) || this.money < def.price ) return false;
		this.money -= def.price;
		this.garage[ id ] = { upgrades: defaultUpgrades(), livery: defaultLivery( id ) };
		this.selected = id;
		this.save();
		return true;

	}

	// sell a craft (not the last one) for half of what it and its parts cost
	sellValue( id ) {

		const def = VEHICLES[ id ];
		const g = this.garage[ id ];
		if ( ! def || ! g ) return 0;
		let v = def.price;
		for ( const k of Object.keys( UPGRADES ) ) for ( let lv = 1; lv <= ( g.upgrades[ k ] | 0 ); lv ++ ) v += upgradeCost( id, k, lv );
		return Math.round( v * 0.5 / 50 ) * 50;

	}

	sellVehicle( id ) {

		if ( ! this.owns( id ) || Object.keys( this.garage ).length < 2 ) return 0;
		const v = this.sellValue( id );
		delete this.garage[ id ];
		this.money += v;
		if ( this.selected === id ) this.selected = Object.keys( this.garage )[ 0 ];
		this.save();
		return v;

	}

	select( id ) {

		if ( ! this.owns( id ) ) return false;
		this.selected = id;
		this.save();
		return true;

	}

	nextUpgrade( id, key ) {

		const g = this.garage[ id ];
		if ( ! g ) return null;
		if ( ! upgradeAllowed( id, key ) ) return null;
		const lv = ( g.upgrades[ key ] | 0 ) + 1;
		const L = UPGRADES[ key ].levels[ lv ];
		return L ? { lv, label: L.label, cost: upgradeCost( id, key, lv ) } : null;

	}

	buyUpgrade( id, key ) {

		const n = this.nextUpgrade( id, key );
		if ( ! n || this.money < n.cost ) return null;
		this.money -= n.cost;
		this.garage[ id ].upgrades[ key ] = n.lv;
		this.save();
		return n;

	}

	setLivery( id, livery ) {

		if ( ! this.owns( id ) ) return;
		this.garage[ id ].livery = { ...this.garage[ id ].livery, ...livery };
		this.save();

	}

	// a finished race: prize money, reputation (your rank), your rating, the event's best result, lap
	// records, stats by class, the recent races. opponents: the AI's skills (0..1), for the rating
	recordResult( { eventId, eventName, place, prize, time, bestLap, trackKey, field, cls = 'pwc-rec', format = 'circuit', medal = 0, opponents = [], craft = '' } ) {

		const rankBefore = rankFor( this.rep ).index;
		this.money += prize;
		this.stats.earned += prize;
		this.stats.races ++;
		const trial = format === 'timetrial';
		const win = trial ? medal === 1 : place === 1;
		// a podium is a top three that beat someone (last of two in a duel is not one)
		const podium = trial ? medal > 0 : place <= 3 && ( place === 1 || place < ( field || 99 ) );
		if ( win ) this.stats.wins ++;
		if ( podium ) this.stats.podiums ++;
		if ( trial && medal ) this.stats.medals = ( this.stats.medals || 0 ) + 1;
		// reputation: how many you beat (a medal in a time trial), more in the big classes, a bonus for a
		// first win of an event
		const e = eventId ? ( this.events[ eventId ] || ( this.events[ eventId ] = { best: 99, wins: 0, bestTime: null, medal: 0 } ) ) : null;
		const firstWin = !! ( e && win && ! e.wins );
		let base = trial ? ( [ 0, 40, 25, 14 ][ medal ] || 4 ) : Math.max( 0, ( field || 6 ) + 1 - place ) * 8 + ( place === 1 ? 20 : 0 );
		if ( firstWin ) base += 30;
		const repGain = Math.round( base * ( CLASS_REP[ cls ] || 1 ) );
		this.rep += repGain;
		// rating: an Elo-style score against the field you raced (the AI rated by their skill)
		let ratingDelta = 0;
		if ( ! trial && opponents.length ) {

			let expected = 0;
			for ( const sk of opponents ) expected += 1 / ( 1 + Math.pow( 10, ( ( 700 + sk * 900 ) - this.rating ) / 400 ) );
			const beaten = Math.max( 0, opponents.length + 1 - place );
			ratingDelta = Math.round( 32 * ( beaten - expected ) / Math.sqrt( opponents.length ) );
			this.rating = Math.max( 100, this.rating + ratingDelta );
			this.peakRating = Math.max( this.peakRating, this.rating );

		}

		if ( e ) {

			if ( ! trial ) e.best = Math.min( e.best, place );
			if ( trial && medal ) e.medal = e.medal ? Math.min( e.medal, medal ) : medal;
			if ( win ) e.wins ++;
			if ( Number.isFinite( time ) && ( ! e.bestTime || time < e.bestTime ) ) e.bestTime = time;

		}

		const c = this.byClass[ cls ] || ( this.byClass[ cls ] = { races: 0, wins: 0, podiums: 0, earned: 0 } );
		c.races ++;
		if ( win ) c.wins ++;
		if ( podium ) c.podiums ++;
		c.earned += prize;
		let lapRecord = false;
		if ( trackKey && Number.isFinite( bestLap ) && ( ! this.records[ trackKey ] || bestLap < this.records[ trackKey ] ) ) {

			this.records[ trackKey ] = bestLap;
			lapRecord = true;

		}

		this.history.unshift( { t: Date.now(), event: eventName || eventId, place, medal, field, prize, craft, rating: this.rating, repGain } );
		this.history.length = Math.min( this.history.length, 30 );
		this.save();
		const rankAfter = rankFor( this.rep ).index;
		return { lapRecord, repGain, ratingDelta, rankUp: rankAfter > rankBefore ? rankFor( this.rep ) : null, firstWin };

	}


	// ---------------------------------------------------------------- championships

	// a new season (or a restart): round 1, everyone on no points
	seriesStart( id, roster ) {

		const points = { __you: 0 };
		for ( const r of roster ) points[ r.name ] = 0;
		this.series[ id ] = { round: 0, roster, points, places: {}, done: false, started: Date.now(), final: 0 };
		this.save();
		return this.series[ id ];

	}

	// a round raced: order is the finishing order by name ('__you' for you); points for every place. At
	// the end of the season: the purse, reputation and the trophy for the top three
	seriesRecord( id, order ) {

		const s = SERIES_BY_ID[ id ], p = this.series[ id ];
		if ( ! s || ! p || p.done ) return null;
		const gained = {};
		order.forEach( ( name, i ) => {

			const pts = SERIES_POINTS[ i ] || 0;
			p.points[ name ] = ( p.points[ name ] || 0 ) + pts;
			( p.places[ name ] || ( p.places[ name ] = [] ) ).push( i + 1 );
			gained[ name ] = pts;

		} );
		p.round ++;
		const standings = seriesStandings( p );
		let final = null;
		if ( p.round >= s.rounds.length ) {

			p.done = true;
			const pos = standings.findIndex( ( r ) => r.you ) + 1;
			p.final = pos;
			const purse = s.purse[ pos - 1 ] || 0, rep = s.repBonus[ pos - 1 ] || 0;
			this.money += purse;
			this.stats.earned += purse;
			this.rep += rep;
			if ( pos <= 3 ) this.trophies[ id ] = Math.min( this.trophies[ id ] || 9, pos );
			this.stats.titles = ( this.stats.titles || 0 ) + ( pos === 1 ? 1 : 0 );
			final = { pos, purse, rep };

		}

		this.save();
		return { gained: gained.__you || 0, standings, final, round: p.round };

	}

	// ---------------------------------------------------------------- sponsors

	signSponsor( id ) {

		const sp = SPONSOR_BY_ID[ id ];
		if ( ! sp || this.sponsor || this.rep < sp.rep ) return false;
		this.money += sp.sign;
		this.stats.earned += sp.sign;
		this.sponsor = { id, left: sp.races, tally: { wins: 0, podiums: 0, clean: 0, endurance: 0 }, earned: sp.sign, hit: false, ride: newRide() };
		this.save();
		return true;

	}

	// tear up the contract you have (nothing more from it) and sign another
	switchSponsor( id ) {

		const sp = SPONSOR_BY_ID[ id ];
		if ( ! sp || this.rep < sp.rep || ( this.sponsor && this.sponsor.id === id ) ) return false;
		const old = this.sponsor;
		this.sponsor = null;
		if ( this.signSponsor( id ) ) return true;
		this.sponsor = old;
		return false;

	}

	// riding in the sponsor's zone (Career.js sponsorZone): dm metres at mph in a craft of class cls. Pays
	// per 100 m (above RIDE_MIN_MPH), a bonus every RIDE_EVERY_KM km and each speed bonus once per
	// contract. Returns { pay, events: [ { kind: 'every' | 'speed', km | mph, pay } ] } or null (no
	// sponsor, or they don't back this class). Saves when a bonus lands; the per-km pay marks the save
	// dirty (the game writes it now and then: saveQuiet)
	sponsorRide( dm, mph, cls ) {

		const c = this.sponsor;
		const sp = c && SPONSOR_BY_ID[ c.id ];
		if ( ! sp || ! sp.ride || ! sponsorCovers( sp, cls ) ) return null;
		const r = c.ride || ( c.ride = newRide() );
		const events = [];
		let pay = 0;
		if ( mph >= RIDE_MIN_MPH && dm > 0 && dm < 200 ) r.m += dm;
		const steps = Math.floor( r.m / 100 ) - r.paid;
		if ( steps > 0 ) {

			r.paid += steps;
			pay += Math.round( steps * sp.ride.km / 10 );

		}

		const every = Math.floor( r.m / 1000 / RIDE_EVERY_KM );
		if ( every > r.every ) {

			const v = ( every - r.every ) * sp.ride.every;
			r.every = every;
			pay += v;
			events.push( { kind: 'every', km: every * RIDE_EVERY_KM, pay: v } );

		}

		for ( const [ s, v ] of sp.ride.speeds ) if ( mph >= s && ! r.speeds.includes( s ) ) {

			r.speeds.push( s );
			pay += v;
			events.push( { kind: 'speed', mph: s, pay: v } );

		}

		if ( pay ) {

			this.money += pay;
			this.stats.earned += pay;
			c.earned += pay;
			r.earned += pay;
			this._dirty = true;

		}

		if ( events.length ) this.save();
		return { pay, events };

	}

	// a delivery side job done (ok) or lost: pay, the km run
	recordDelivery( { ok, pay = 0, km = 0 } ) {

		const d = this.deliveries;
		if ( ok ) {

			d.done ++;
			d.earned += pay;
			d.best = Math.max( d.best, pay );
			this.money += pay;
			this.stats.earned += pay;

		} else d.failed ++;

		d.km += km;
		this.save();

	}

	// an online race: the prize (cash only: online races leave the career's reputation and rating alone)
	recordNetRace( { place, field, prize = 0, dnf = false } ) {

		const n = this.net;
		n.races ++;
		if ( ! dnf && place === 1 && field > 1 ) n.wins ++;
		if ( ! dnf && place <= 3 && field > 1 ) n.podiums ++;
		n.earned += prize;
		this.money += prize;
		this.stats.earned += prize;
		this.save();

	}

	// write the save without telling the listeners (the in-game trickle of pay: no reload of the craft)
	saveQuiet() {

		const s = storage();
		this.lastSaved = Date.now();
		this._dirty = false;
		if ( s ) try {

			const json = JSON.stringify( this.toJSON() );
			s.setItem( KEY, json );
			s.setItem( BACKUP, json );

		} catch ( e ) { /* full or blocked: play on */ }

	}

	dropSponsor() {

		this.sponsor = null;
		this.save();

	}

	// a race under contract: the bonuses for its goals, the target's bonus once reached, the contract's
	// end. first: the event's winning prize (the goals are shares of it)
	sponsorResult( { cls, format, place, field, missed = 0, lapRecord = false, medal = 0, first = 0 } ) {

		const c = this.sponsor;
		const sp = c && SPONSOR_BY_ID[ c.id ];
		if ( ! sp || ! sponsorCovers( sp, cls ) ) return null;
		const trial = format === 'timetrial';
		const win = trial ? medal === 1 : place === 1;
		const podium = trial ? medal > 0 : place <= 3 && ( place === 1 || place < field );
		const top = trial ? medal > 0 : place <= Math.ceil( field / 2 );
		const met = { win, podium, finish: top, clean: ! trial && missed === 0 && field > 1, endurance: format === 'endurance' && top, lap: lapRecord };
		const lines = [];
		let pay = 0;
		for ( const [ g, share ] of Object.entries( sp.goals ) ) if ( met[ g ] ) {

			const v = Math.round( first * share / 50 ) * 50;
			pay += v;
			lines.push( [ g, v ] );

		}

		if ( win ) c.tally.wins ++;
		if ( podium ) c.tally.podiums ++;
		if ( met.clean ) c.tally.clean ++;
		if ( met.endurance ) c.tally.endurance ++;
		let bonus = 0;
		const [ tk, tv ] = Object.entries( sp.target ).find( ( [ k ] ) => k !== 'bonus' );
		if ( ! c.hit && c.tally[ tk ] >= tv ) {

			c.hit = true;
			bonus = sp.target.bonus;
			pay += bonus;

		}

		c.left --;
		c.earned += pay;
		this.money += pay;
		this.stats.earned += pay;
		const ended = c.left <= 0;
		if ( ended ) {

			this.sponsorsDone[ c.id ] = ( this.sponsorsDone[ c.id ] || 0 ) + 1;
			this.sponsor = null;

		}

		this.save();
		return { name: sp.name, color: sp.color, pay, lines, bonus, ended, left: c.left, earned: c.earned };

	}

}
