import { VEHICLES } from './Vehicles.js';
import { UPGRADES, defaultUpgrades, upgradeCost, upgradeAllowed } from './Upgrades.js';
import { rankFor, CLASS_REP } from './Events.js';

// The career save: money, the garage (each craft's own upgrades and paint), the craft in use, event
// results, lap records, your rank (reputation), your racing rating, stats by class and your recent races.
// Kept in localStorage (it never leaves the browser), written after every change, with the previous
// save kept as a backup (a damaged save falls back to it). exportCode() / importCode() move a career to
// another browser or device. online: the career's leaderboard identity (an id and a secret, made here; the
// save code carries it, so a career moved to another device keeps its place on the board) and whether
// you have joined the online leaderboard (src/race/Leaderboard.js).

const KEY = 'wakesplash.save.v1';
const BACKUP = KEY + '.bak';
export const START_RATING = 1000;
export const START_MONEY = 4000;
export const START_CRAFT = 'sprite';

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

	}

	get rank() {

		return rankFor( this.rep );

	}

	// the selected craft id straight from storage (App reads it before the game exists)
	static peekSelected() {

		try {

			const s = storage();
			const d = s && JSON.parse( s.getItem( KEY ) || 'null' );
			if ( d && d.selected && VEHICLES[ d.selected ] && d.garage && d.garage[ d.selected ] ) return d.selected;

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
		for ( const [ id, g ] of Object.entries( d.garage || {} ) ) {

			if ( ! VEHICLES[ id ] ) continue;
			this.garage[ id ] = { upgrades: { ...defaultUpgrades(), ...( g.upgrades || {} ) }, livery: { ...defaultLivery( id ), ...( g.livery || {} ) } };

		}

		if ( ! Object.keys( this.garage ).length ) this.garage[ START_CRAFT ] = { upgrades: defaultUpgrades(), livery: defaultLivery( START_CRAFT ) };
		this.selected = this.garage[ d.selected ] ? d.selected : Object.keys( this.garage )[ 0 ];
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
		return this;

	}

	toJSON() {

		return {
			v: 2, money: this.money, garage: this.garage, selected: this.selected, name: this.name, number: this.number,
			rep: this.rep, events: this.events, records: this.records, stats: this.stats, byClass: this.byClass,
			history: this.history, rating: this.rating, peakRating: this.peakRating, settings: this.settings,
			created: this.created, lastSaved: this.lastSaved, online: this.online,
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

}
