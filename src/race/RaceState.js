import { VEHICLES } from './Vehicles.js';
import { UPGRADES, defaultUpgrades, upgradeCost } from './Upgrades.js';

// The career save: money, the garage (each craft's own upgrades and paint), the craft in use, event
// results and lap records. Kept in localStorage (it never leaves the browser).

const KEY = 'wakesplash.save.v1';
export const START_MONEY = 4000;
export const START_CRAFT = 'sprite';

function storage() {

	try {

		return typeof localStorage !== 'undefined' ? localStorage : null;

	} catch ( e ) {

		return null;

	}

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
		this.stats = { races: 0, wins: 0, podiums: 0, earned: 0, distance: 0 };
		this.settings = { units: 'mph', camera: 'chase', difficulty: 'normal' };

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
		try {

			const d = JSON.parse( s.getItem( KEY ) || 'null' );
			if ( ! d ) return this;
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
			this.settings = { ...this.settings, ...( d.settings || {} ) };

		} catch ( e ) {

			console.warn( 'save unreadable; starting fresh', e );

		}

		return this;

	}

	save() {

		const s = storage();
		if ( ! s ) return;
		try {

			s.setItem( KEY, JSON.stringify( {
				money: this.money, garage: this.garage, selected: this.selected, name: this.name, number: this.number,
				rep: this.rep, events: this.events, records: this.records, stats: this.stats, settings: this.settings,
			} ) );

		} catch ( e ) { /* full or blocked: play on */ }

		for ( const f of this._listeners ) f( this );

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

	// a finished race: prize money, reputation, the event's best result, lap records
	recordResult( { eventId, place, prize, time, bestLap, trackKey, field } ) {

		this.money += prize;
		this.stats.earned += prize;
		this.stats.races ++;
		if ( place === 1 ) this.stats.wins ++;
		if ( place <= 3 ) this.stats.podiums ++;
		this.rep += Math.max( 0, ( field || 6 ) + 1 - place ) * 10;
		if ( eventId ) {

			const e = this.events[ eventId ] || ( this.events[ eventId ] = { best: 99, wins: 0, bestTime: null } );
			e.best = Math.min( e.best, place );
			if ( place === 1 ) e.wins ++;
			if ( Number.isFinite( time ) && ( ! e.bestTime || time < e.bestTime ) ) e.bestTime = time;

		}

		let lapRecord = false;
		if ( trackKey && Number.isFinite( bestLap ) && ( ! this.records[ trackKey ] || bestLap < this.records[ trackKey ] ) ) {

			this.records[ trackKey ] = bestLap;
			lapRecord = true;

		}

		this.save();
		return { lapRecord };

	}

}
