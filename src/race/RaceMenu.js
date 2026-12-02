import { VEHICLES, VEHICLE_ORDER, CLASSES, LIVERY_STYLES, PAINT_SWATCHES } from './Vehicles.js';
import { TRACKS } from './Tracks.js';
import { EVENTS, FORMATS, RANKS, rankFor } from './Events.js';
import { UPGRADES, UPGRADE_ORDER, craftStats, statBars, upgradeAllowed } from './Upgrades.js';
import { fmt, ordinal } from './RaceGame.js';
import { VERSION } from '../version.js';

// The menus over the live 3D scene (your craft turning in the showroom behind them):
//   main      career, garage, dealership, free ride, settings; your money, reputation and craft
//   events    the career events by class: track, laps, conditions, entry, prizes, your best
//   garage    your craft: choose one, fit performance parts, paint it, sell it
//   dealer    every craft for sale: stats, preview it in the water, take a test ride, buy it
//   settings  difficulty, units, camera, sound, graphics; reset the career
//   pause     resume, restart, quit (in a race / free ride)
//   results   the finishing order, times, your prize

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};
const money = ( v ) => '$' + Math.round( v ).toLocaleString( 'en-US' );
const hex = ( v ) => '#' + ( v >>> 0 ).toString( 16 ).padStart( 6, '0' );
const esc = ( s ) => String( s ).replace( /[&<>"']/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ c ] ) );

const SEA_ICON = { Calm: '◡', Breezy: '〰', Choppy: '≈', Rough: '≋' };
const hourText = ( t ) => {

	const hh = Math.floor( t ), mm = Math.round( ( t - hh ) * 60 );
	const ap = hh >= 12 ? 'pm' : 'am';
	return `${ ( ( hh + 11 ) % 12 ) + 1 }:${ String( mm ).padStart( 2, '0' ) } ${ ap }`;

};

export class RaceMenu {

	constructor( game ) {

		this.game = game;
		this.state = game.state;
		const root = this.root = h( 'div', 'ws-menu' );
		root.innerHTML = `
			<div class="ws-scrim"></div>
			<div class="ws-top">
				<div class="ws-logo"><span class="ws-logo-w">WAKE</span><span class="ws-logo-s">SPLASH</span><i class="ws-logo-drop"></i></div>
				<div class="ws-wallet"><span class="ws-money"></span><span class="ws-rep"></span></div>
			</div>
			<div class="ws-screen"></div>
			<div class="ws-loading" hidden><div class="ws-spinner"></div><span></span></div>
			<div class="ws-ver">Wake Splash v${ VERSION } · built on Water Wars</div>`;
		document.body.append( root );
		this.screenEl = root.querySelector( '.ws-screen' );
		this.visible = false;
		this.screen = null;
		this.eventClass = null;
		this.garageId = this.state.selected;
		this.dealerClass = 'pwc-rec';
		this.dealerId = null;
		this.garageTab = 'perf';
		// keep keys typed in the menus from driving the craft
		root.addEventListener( 'keydown', ( e ) => e.stopPropagation() );
		root.addEventListener( 'pointerdown', ( e ) => e.stopPropagation() );
		this.state.onChange( () => this.refreshWallet() );
		this.show( 'main' );

	}

	refreshWallet() {

		this.root.querySelector( '.ws-money' ).textContent = money( this.state.money );
		this.root.querySelector( '.ws-rep' ).textContent = `${ this.state.rep } REP`;

	}

	hide() {

		this.visible = false;
		this.root.classList.add( 'hidden' );
		this.screen = null;

	}

	loading( on, text = '' ) {

		const l = this.root.querySelector( '.ws-loading' );
		l.hidden = ! on;
		l.querySelector( 'span' ).textContent = text;
		if ( on ) this.root.classList.remove( 'hidden' );

	}

	update() {

		// (the overlay covers the canvas while it's open, so clicks never reach it to capture the mouse)

	}

	show( screen, data ) {

		this.visible = true;
		this.screen = screen;
		this.root.classList.remove( 'hidden' );
		this.root.dataset.screen = screen;
		this.refreshWallet();
		const el = this.screenEl;
		el.innerHTML = '';
		const fn = this[ 'screen_' + screen ];
		if ( fn ) fn.call( this, el, data );
		if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();

	}

	btn( label, cls, on, attrs = '' ) {

		const b = h( 'button', 'ws-btn ' + ( cls || '' ), label );
		b.type = 'button';
		if ( attrs ) for ( const [ k, v ] of Object.entries( attrs ) ) b.setAttribute( k, v );
		b.addEventListener( 'click', ( e ) => {

			e.stopPropagation();
			if ( this.game.app.audio ) this.game.app.audio.resume();
			on && on( e );

		} );
		return b;

	}

	// ---------------------------------------------------------------- main

	screen_main( el ) {

		const st = this.state, g = this.game;
		if ( g._preview ) g.setPlayerCraft( st.selected, { place: true } );
		const id = st.selected, def = VEHICLES[ id ];
		const left = h( 'div', 'ws-main-left' );
		const nav = h( 'div', 'ws-nav' );
		nav.append(
			this.btn( '<b>Career</b><span>Race events for prize money</span>', 'big primary', () => this.show( 'events' ) ),
			this.btn( '<b>Garage</b><span>Upgrade and paint your craft</span>', 'big', () => {

				this.garageId = st.selected;
				this.show( 'garage' );

			} ),
			this.btn( '<b>Dealership</b><span>Buy, or test ride any craft for free</span>', 'big', () => this.show( 'dealer' ) ),
			this.btn( '<b>Free Ride</b><span>Take your craft out on the water</span>', 'big', () => g.freeRide() ),
			this.btn( '<b>Career Stats</b><span>Your rank, rating, records and races</span>', 'big', () => this.show( 'stats' ) ),
			this.btn( '<b>Leaderboard</b><span>Compare ranks and lap times online</span>', 'big', () => this.show( 'leaderboard' ) ),
			this.btn( '<b>Settings</b><span>Difficulty, sound, graphics, save backup</span>', 'big', () => this.show( 'settings' ) ),
		);
		left.append( nav );
		// the racer
		const prof = h( 'div', 'ws-profile ws-glass' );
		prof.innerHTML = `
			<label>Racer name<input class="ws-in-name" maxlength="16" placeholder="Your name" value="${ esc( st.name ) }"/></label>
			<label>Number<input class="ws-in-num" type="number" min="1" max="99" value="${ st.number }"/></label>
			<div class="ws-prof-stats"><span><b>${ st.stats.races }</b> races</span><span><b>${ st.stats.wins }</b> wins</span><span><b>${ st.stats.podiums }</b> podiums</span><span><b>${ money( st.stats.earned ) }</b> earned</span></div>`;
		prof.querySelector( '.ws-in-name' ).addEventListener( 'change', ( e ) => {

			st.name = e.target.value.trim().slice( 0, 16 );
			st.save();
			// on the leaderboard: the new name goes up with it
			if ( g.board.joined ) g.board.submit().catch( ( err ) => this.toast( err.message ) );

		} );
		prof.querySelector( '.ws-in-num' ).addEventListener( 'change', ( e ) => {

			st.number = Math.max( 1, Math.min( 99, Number( e.target.value ) | 0 ) || 7 );
			e.target.value = st.number;
			st.save();

		} );
		left.append( prof );
		el.append( left );
		const right = h( 'div', 'ws-main-right' );
		right.append( this.rankCard(), this.craftCard( id, { title: 'Your craft' } ) );
		el.append( right );
		void def;

	}

	// your rank (reputation), its progress to the next, your rating; saved after every race
	rankCard() {

		const st = this.state, r = st.rank;
		const card = h( 'div', 'ws-rank ws-glass' );
		const saved = st.lastSaved ? `saved ${ new Date( st.lastSaved ).toLocaleTimeString( [], { hour: 'numeric', minute: '2-digit' } ) }` : 'new career';
		card.innerHTML = `
			<div class="ws-rank-top"><span class="ws-rank-badge" style="--c:${ r.color }">${ r.index + 1 }</span>
				<div><div class="ws-card-kicker">Rank · ${ saved }</div><b class="ws-rank-name" style="color:${ r.color }">${ r.name }</b></div>
				<div class="ws-rating"><span>Rating</span><b>${ st.rating }</b></div></div>
			<div class="ws-rank-bar"><i style="width:${ ( r.progress * 100 ).toFixed( 0 ) }%;background:${ r.color }"></i></div>
			<div class="ws-rank-sub">${ r.next ? `${ st.rep } / ${ r.next.rep } rep to <b>${ r.next.name }</b>` : `${ st.rep } rep · the top of the ladder` }</div>`;
		return card;

	}

	craftCard( id, { title = '', actions = null } = {} ) {

		const def = VEHICLES[ id ], cls = CLASSES[ def.class ];
		const g = this.state.craft( id );
		const bars = statBars( id, g ? g.upgrades : undefined );
		const st = craftStats( id, g ? g.upgrades : undefined );
		const card = h( 'div', 'ws-card ws-glass' );
		card.innerHTML = `
			${ title ? `<div class="ws-card-kicker">${ title }</div>` : '' }
			<div class="ws-card-head"><span class="ws-class" style="--c:${ cls.color }">${ cls.short }</span><span class="ws-maker">${ def.maker }</span></div>
			<div class="ws-card-name">${ def.name }</div>
			<p class="ws-card-blurb">${ def.blurb }</p>
			<div class="ws-specs">
				<span><b>${ Math.round( def.hp * ( UPGRADES.engine.levels[ g ? g.upgrades.engine : 0 ].power ) ) }</b>hp</span>
				<span><b>${ Math.round( st.topMph ) }</b>mph</span>
				<span><b>${ Math.round( st.mass ) }</b>kg</span>
				<span><b>${ def.propulsion === 'jet' ? 'Jet' : def.propulsion === 'surface' ? 'Surface' : def.propulsion === 'sterndrive' ? 'Sterndrive' : def.propulsion === 'outboard' ? 'Outboard' : 'Shaft' }</b>drive</span>
			</div>
			<div class="ws-bars">
				${ this.bar( 'Top speed', bars.speed ) }${ this.bar( 'Acceleration', bars.accel ) }${ this.bar( 'Handling', bars.handling ) }${ this.bar( 'Nitrous', bars.boost ) }
			</div>`;
		if ( actions ) {

			const row = h( 'div', 'ws-card-actions' );
			for ( const a of actions ) row.append( a );
			card.append( row );

		}

		return card;

	}

	bar( label, v, extra = null ) {

		return `<div class="ws-bar"><span>${ label }</span><div><i style="width:${ ( Math.max( 0.02, v ) * 100 ).toFixed( 0 ) }%"></i>${ extra !== null ? `<i class="ws-bar-up" style="left:${ ( v * 100 ).toFixed( 0 ) }%;width:${ ( Math.max( 0, extra - v ) * 100 ).toFixed( 0 ) }%"></i>` : '' }</div></div>`;

	}

	back( to = 'main' ) {

		return this.btn( '‹ Back', 'ghost ws-back', () => this.show( to ) );

	}

	// ---------------------------------------------------------------- events

	screen_events( el ) {

		const st = this.state, g = this.game;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Career' ) );
		el.append( head );
		const owned = new Set( Object.keys( st.garage ).map( ( id ) => VEHICLES[ id ].class ) );
		if ( ! this.eventClass ) this.eventClass = VEHICLES[ st.selected ].class;
		const tabs = h( 'div', 'ws-tabs' );
		for ( const [ k, c ] of Object.entries( CLASSES ) ) {

			const t = this.btn( `<i style="background:${ c.color }"></i>${ c.name }${ owned.has( k ) ? '' : ' <em>🔒</em>' }`, 'tab' + ( k === this.eventClass ? ' on' : '' ), () => {

				this.eventClass = k;
				this.show( 'events' );

			} );
			tabs.append( t );

		}

		el.append( tabs );
		const cls = CLASSES[ this.eventClass ];
		const elig = Object.keys( st.garage ).filter( ( id ) => VEHICLES[ id ].class === this.eventClass );
		const note = h( 'div', 'ws-note' );
		note.innerHTML = elig.length
			? `${ cls.blurb } Racing with: <b>${ VEHICLES[ elig.includes( st.selected ) ? st.selected : elig[ 0 ] ].name }</b>${ elig.length > 1 ? ' (change it in the garage)' : '' }`
			: `${ cls.blurb } <b>You need a ${ cls.name } craft to enter</b>: see the dealership.`;
		el.append( note );
		const list = h( 'div', 'ws-events' );
		for ( const ev of EVENTS.filter( ( e ) => e.class === this.eventClass ) ) {

			const t = TRACKS[ ev.track ];
			const res = st.events[ ev.id ];
			const locked = st.rep < ( ev.rep || 0 );
			const card = h( 'div', 'ws-event ws-glass' + ( locked ? ' locked' : '' ) );
			const fmtId = ev.format || ( t.drag ? 'drag' : t.loop === false ? 'sprint' : 'circuit' );
			const F = FORMATS[ fmtId ];
			const trial = fmtId === 'timetrial';
			const medal = ! res ? '' : trial ? ( [ '', '🥇', '🥈', '🥉' ][ res.medal ] || '' ) : ( res.best === 1 ? '🥇' : res.best === 2 ? '🥈' : res.best === 3 ? '🥉' : res.best < 99 ? ordinal( res.best ) : '' );
			const sea = ev.sea || t.sea, hour = ev.time ?? t.time;
			const lapsTxt = ! t.loop ? ( t.drag ? '1/8 mile' : 'point to point' ) : `${ ev.laps } lap${ ev.laps > 1 ? 's' : '' }`;
			const need = rankFor( ev.rep || 0 );
			card.innerHTML = `
				<div class="ws-ev-top"><b>${ ev.name }</b><span class="ws-medal">${ medal }</span></div>
				<div class="ws-ev-tags"><span class="ws-fmt ws-fmt-${ fmtId }">${ F.name }</span>${ ev.reverse ? '<span class="ws-fmt ws-fmt-rev">Reverse</span>' : '' }</div>
				<div class="ws-ev-track">${ t.name } · ${ lapsTxt } · ${ ( ( t.loop ? ev.laps : 1 ) * this.trackLength( ev.track ) / 1000 ).toFixed( 1 ) } km</div>
				<p>${ fmtId === 'duel' ? `One on one against <b>${ esc( ev.rival || 'a rival' ) }</b>. ` : '' }${ F.blurb } ${ t.blurb }</p>
				<div class="ws-ev-meta">
					<span>${ SEA_ICON[ sea ] || '' } ${ sea }</span><span>☀ ${ hourText( hour ) }</span><span>👥 ${ trial ? 'solo' : ev.field + ' racers' }</span>
				</div>
				<div class="ws-ev-money"><span>Entry <b>${ money( ev.entry ) }</b></span><span>${ trial ? 'Gold' : '1st' } <b>${ money( ev.prizes[ 0 ] ) }</b></span>${ ev.prizes[ 2 ] ? `<span>${ trial ? 'Bronze' : '3rd' } <b>${ money( ev.prizes[ 2 ] ) }</b></span>` : '' }</div>
				${ res && res.bestTime ? `<div class="ws-ev-best">Best: ${ trial ? ( [ 'no medal', 'gold', 'silver', 'bronze' ][ res.medal || 0 ] ) : ordinal( res.best ) } · ${ fmt( res.bestTime ) } · ${ res.wins } win${ res.wins === 1 ? '' : 's' }</div>` : '' }`;
			const act = h( 'div', 'ws-ev-act' );
			if ( locked ) act.append( h( 'span', 'ws-lock', `🔒 Rank: <b style="color:${ need.color }">${ need.name }</b> (${ ev.rep } rep)` ) );
			else if ( ! elig.length ) act.append( this.btn( `Buy a ${ cls.name }`, 'small', () => {

				this.dealerClass = this.eventClass;
				this.show( 'dealer' );

			} ) );
			else {

				act.append( this.btn( 'Race', 'primary', async () => {

					if ( st.money < ev.entry ) return this.toast( 'Not enough money for the entry fee' );
					const r = await g.startEvent( ev );
					if ( r && r.error ) {

						this.loading( false );
						this.toast( r.error );

					}

				} ) );

			}

			card.append( act );
			list.append( card );

		}

		el.append( list );

	}

	trackLength( id ) {

		const c = this._lens || ( this._lens = {} );
		if ( ! c[ id ] ) {

			// a cheap estimate from the control points (the exact course is built when the race starts)
			const t = TRACKS[ id ];
			let P = t.points;
			if ( t.oval ) {

				c[ id ] = t.oval.half * 2 + Math.PI * 2 * t.oval.r;
				return c[ id ];

			}

			let L = 0;
			for ( let i = 0; i < P.length - ( t.loop ? 0 : 1 ); i ++ ) {

				const a = P[ i ], b = P[ ( i + 1 ) % P.length ];
				L += Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );

			}

			c[ id ] = L * 1.05;

		}

		return c[ id ];

	}

	toast( text ) {

		this.game.toast( text, 2600 );

	}

	// ---------------------------------------------------------------- garage

	screen_garage( el ) {

		const st = this.state, g = this.game;
		if ( ! st.owns( this.garageId ) ) this.garageId = st.selected;
		const id = this.garageId;
		if ( g._craftId !== id || g._preview ) g.setPlayerCraft( id, { place: true } );
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Garage' ) );
		el.append( head );
		// owned craft
		const strip = h( 'div', 'ws-strip' );
		for ( const vid of VEHICLE_ORDER.filter( ( v ) => st.owns( v ) ) ) {

			const d = VEHICLES[ vid ];
			strip.append( this.btn( `<i style="background:${ CLASSES[ d.class ].color }"></i>${ d.name }${ vid === st.selected ? ' <em>ACTIVE</em>' : '' }`, 'chip' + ( vid === id ? ' on' : '' ), () => {

				this.garageId = vid;
				this.show( 'garage' );

			} ) );

		}

		el.append( strip );
		const body = h( 'div', 'ws-garage' );
		const actions = [];
		if ( id !== st.selected ) actions.push( this.btn( 'Make active', 'primary', () => {

			st.select( id );
			this.show( 'garage' );

		} ) );
		if ( Object.keys( st.garage ).length > 1 ) actions.push( this.btn( `Sell ${ money( st.sellValue( id ) ) }`, 'ghost danger', () => {

			if ( ! confirm( `Sell your ${ VEHICLES[ id ].name } for ${ money( st.sellValue( id ) ) }? Its parts and paint go with it.` ) ) return;
			st.sellVehicle( id );
			this.garageId = st.selected;
			g.setPlayerCraft( st.selected, { place: true } );
			this.show( 'garage' );

		} ) );
		body.append( this.craftCard( id, { actions } ) );
		const panel = h( 'div', 'ws-gpanel ws-glass' );
		const tabs = h( 'div', 'ws-tabs small' );
		for ( const [ k, label ] of [ [ 'perf', 'Performance' ], [ 'paint', 'Paint shop' ] ] ) tabs.append( this.btn( label, 'tab' + ( this.garageTab === k ? ' on' : '' ), () => {

			this.garageTab = k;
			this.show( 'garage' );

		} ) );
		panel.append( tabs );
		if ( this.garageTab === 'perf' ) this.perfPanel( panel, id );
		else this.paintPanel( panel, id );
		body.append( panel );
		el.append( body );

	}

	perfPanel( panel, id ) {

		const st = this.state;
		const gar = st.craft( id );
		for ( const key of UPGRADE_ORDER ) {

			const U = UPGRADES[ key ];
			const lv = gar.upgrades[ key ] | 0;
			const next = st.nextUpgrade( id, key );
			const row = h( 'div', 'ws-up' );
			const pips = U.levels.slice( 1 ).map( ( _, i ) => `<i class="${ i < lv ? 'on' : '' }"></i>` ).join( '' );
			row.innerHTML = `<div class="ws-up-name"><b>${ U.name }</b><span>${ U.levels[ lv ].label }</span></div><div class="ws-pips">${ pips }</div>`;
			if ( next ) {

				// what it does to the stat bars
				const after = { ...gar.upgrades, [ key ]: next.lv };
				const a = statBars( id, gar.upgrades ), b = statBars( id, after );
				const gain = key === 'engine' || key === 'propulsion' ? `+${ ( b.topMph - a.topMph ).toFixed( 1 ) } mph` : key === 'turbo' ? `+${ ( b.topMph - a.topMph ).toFixed( 1 ) } mph on boost` : key === 'hull' ? 'grip + weight' : key === 'steering' ? 'turn rate' : `${ craftStats( id, after ).bottle }s boost`;
				const buy = this.btn( `<b>${ next.label }</b><span>${ money( next.cost ) } · ${ gain }</span>`, 'buy' + ( st.money < next.cost ? ' poor' : '' ), () => {

					if ( st.money < next.cost ) return this.toast( 'Not enough money' );
					st.buyUpgrade( id, key );
					this.game.toast( `${ U.name }: ${ next.label } fitted`, 2200 );
					this.show( 'garage' );

				} );
				row.append( buy );

			} else row.append( h( 'div', 'ws-maxed', upgradeAllowed( id, key ) ? 'MAXED' : 'N/A · turbine' ) );
			panel.append( row );

		}

	}

	paintPanel( panel, id ) {

		const st = this.state;
		const lv = st.craft( id ).livery;
		const def = VEHICLES[ id ];
		if ( def.model ) {

			panel.append( h( 'p', 'ws-note', 'This is a Water Wars boat with its own factory paint. The paint shop is for the Wake Splash race craft.' ) );
			return;

		}

		const set = ( k, v ) => {

			st.setLivery( id, { [ k ]: v } );
			this.show( 'garage' );

		};

		const row = ( label, key ) => {

			const r = h( 'div', 'ws-paint-row' );
			r.append( h( 'span', 'ws-paint-label', label ) );
			const sw = h( 'div', 'ws-swatches' );
			for ( const c of PAINT_SWATCHES ) {

				const b = h( 'button', 'ws-swatch' + ( ( lv[ key ] >>> 0 ) === c ? ' on' : '' ) );
				b.type = 'button';
				b.style.background = hex( c );
				b.title = hex( c );
				b.addEventListener( 'click', ( e ) => {

					e.stopPropagation();
					set( key, c );

				} );
				sw.append( b );

			}

			r.append( sw );
			return r;

		};

		panel.append( row( 'Primary', 'a' ), row( 'Graphics', 'b' ), row( 'Accent', 'c' ), row( 'Trim / bottom', 'd' ) );
		const styles = h( 'div', 'ws-paint-row' );
		styles.append( h( 'span', 'ws-paint-label', 'Graphics' ) );
		const sg = h( 'div', 'ws-styles' );
		LIVERY_STYLES.forEach( ( name, i ) => sg.append( this.btn( name, 'chip' + ( ( lv.style | 0 ) === i ? ' on' : '' ), () => set( 'style', i ) ) ) );
		styles.append( sg );
		panel.append( styles );
		const fin = h( 'div', 'ws-paint-row' );
		fin.append( h( 'span', 'ws-paint-label', 'Finish' ) );
		const fg = h( 'div', 'ws-styles' );
		fg.append(
			this.btn( 'Gloss', 'chip' + ( ! lv.flake && lv.gloss !== 0.4 ? ' on' : '' ), () => st.setLivery( id, { flake: 0, gloss: 1 } ) || this.show( 'garage' ) ),
			this.btn( 'Metal flake', 'chip' + ( lv.flake > 0 ? ' on' : '' ), () => st.setLivery( id, { flake: 0.9, gloss: 1 } ) || this.show( 'garage' ) ),
			this.btn( 'Satin', 'chip' + ( lv.gloss === 0.4 ? ' on' : '' ), () => st.setLivery( id, { flake: 0, gloss: 0.4 } ) || this.show( 'garage' ) ),
		);
		fin.append( fg );
		panel.append( fin );
		panel.append( this.btn( 'Factory colours', 'ghost small', () => {

			st.setLivery( id, { ...( VEHICLES[ id ].livery || {} ), flake: VEHICLES[ id ].livery.flake || 0 } );
			this.show( 'garage' );

		} ) );

	}

	// ---------------------------------------------------------------- dealer

	screen_dealer( el ) {

		const st = this.state, g = this.game;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Dealership' ) );
		el.append( head );
		const tabs = h( 'div', 'ws-tabs' );
		for ( const [ k, c ] of Object.entries( CLASSES ) ) tabs.append( this.btn( `<i style="background:${ c.color }"></i>${ c.name }`, 'tab' + ( k === this.dealerClass ? ' on' : '' ), () => {

			this.dealerClass = k;
			this.dealerId = null;
			this.show( 'dealer' );

		} ) );
		el.append( tabs );
		const ids = VEHICLE_ORDER.filter( ( v ) => VEHICLES[ v ].class === this.dealerClass );
		if ( ! ids.includes( this.dealerId ) ) this.dealerId = ids[ 0 ];
		const id = this.dealerId;
		// show it in the water
		if ( g._craftId !== id ) g.setPlayerCraft( id, { place: true, preview: ! st.owns( id ) } );
		const body = h( 'div', 'ws-garage' );
		const strip = h( 'div', 'ws-strip col' );
		for ( const vid of ids ) {

			const d = VEHICLES[ vid ];
			strip.append( this.btn( `<b>${ d.name }</b><span>${ st.owns( vid ) ? 'OWNED' : money( d.price ) }</span>`, 'chip wide' + ( vid === id ? ' on' : '' ), () => {

				this.dealerId = vid;
				this.show( 'dealer' );

			} ) );

		}

		body.append( strip );
		const def = VEHICLES[ id ];
		const actions = [];
		if ( st.owns( id ) ) actions.push( h( 'span', 'ws-owned', 'In your garage' ) );
		else actions.push( this.btn( `Buy · ${ money( def.price ) }`, 'primary' + ( st.money < def.price ? ' poor' : '' ), () => {

			if ( st.money < def.price ) return this.toast( `You need ${ money( def.price - st.money ) } more` );
			if ( ! confirm( `Buy the ${ def.name } for ${ money( def.price ) }?` ) ) return;
			st.buyVehicle( id );
			g.toast( `The ${ def.name } is yours`, 2600 );
			this.garageId = id;
			this.show( 'garage' );

		} ) );
		actions.push( this.btn( 'Test ride', 'ghost', () => g.freeRide( id ) ) );
		body.append( this.craftCard( id, { actions } ) );
		el.append( body );

	}

	// ---------------------------------------------------------------- settings

	screen_settings( el ) {

		const st = this.state, g = this.game, app = g.app;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Settings' ) );
		el.append( head );
		const box = h( 'div', 'ws-settings ws-glass' );
		const opt = ( label, key, options ) => {

			const r = h( 'div', 'ws-set-row' );
			r.append( h( 'span', '', label ) );
			const o = h( 'div', 'ws-styles' );
			for ( const [ v, t ] of options ) o.append( this.btn( t, 'chip' + ( st.settings[ key ] === v ? ' on' : '' ), () => {

				st.settings[ key ] = v;
				st.save();
				if ( key === 'camera' ) g.cam.mode = v;
				this.show( 'settings' );

			} ) );
			r.append( o );
			box.append( r );

		};

		opt( 'Difficulty', 'difficulty', [ [ 'easy', 'Easy' ], [ 'normal', 'Normal' ], [ 'hard', 'Hard' ] ] );
		opt( 'Speed units', 'units', [ [ 'mph', 'mph' ], [ 'kmh', 'km/h' ], [ 'kn', 'knots' ] ] );
		opt( 'Camera', 'camera', [ [ 'chase', 'Chase' ], [ 'far', 'Far chase' ], [ 'hood', 'Bow' ], [ 'rider', 'Rider' ] ] );
		// graphics: the render scale (the temporal upscaler fills in)
		const gr = h( 'div', 'ws-set-row' );
		gr.append( h( 'span', '', 'Render resolution' ) );
		const go = h( 'div', 'ws-styles' );
		for ( const [ v, t ] of [ [ 0.5, 'Fast' ], [ 0.7, 'Balanced' ], [ 0.85, 'Sharp' ], [ 1, 'Full' ] ] ) go.append( this.btn( t, 'chip' + ( Math.abs( app.settings.renderScale - v ) < 0.03 ? ' on' : '' ), () => {

			app.setRenderScale( v );
			this.show( 'settings' );

		} ) );
		gr.append( go );
		box.append( gr );
		// sound
		const sr = h( 'div', 'ws-set-row' );
		sr.append( h( 'span', '', 'Sound' ) );
		const so = h( 'div', 'ws-styles' );
		const muted = app.audio && app.audio.muted;
		so.append( this.btn( muted ? 'Off' : 'On', 'chip on', () => {

			if ( app.audio ) app.audio.setMuted( ! app.audio.muted );
			this.show( 'settings' );

		} ) );
		so.append( this.btn( 'Engines quieter', 'chip', () => {

			g.audio.volume = Math.max( 0.2, g.audio.volume - 0.2 );
			this.toast( `Engine volume ${ Math.round( g.audio.volume * 100 ) }%` );

		} ), this.btn( 'Engines louder', 'chip', () => {

			g.audio.volume = Math.min( 1.6, g.audio.volume + 0.2 );
			this.toast( `Engine volume ${ Math.round( g.audio.volume * 100 ) }%` );

		} ) );
		sr.append( so );
		box.append( sr );
		const adv = h( 'div', 'ws-set-row' );
		adv.append( h( 'span', '', 'Advanced' ) );
		const ao = h( 'div', 'ws-styles' );
		ao.append( this.btn( 'World & graphics panel (H)', 'chip', () => {

			document.body.classList.add( 'ws-adv' );
			app.ui && app.ui.ui && app.ui.ui.togglePanel( true );

		} ) );
		ao.append( this.btn( document.body.classList.contains( 'ws-fps' ) ? 'Hide frame rate' : 'Show frame rate', 'chip', () => {

			document.body.classList.toggle( 'ws-fps' );
			this.show( 'settings' );

		} ) );
		ao.append( this.btn( 'Photo mode (P)', 'chip', () => {

			this.hide();
			app.ui && app.ui.ui && app.ui.ui.setPhotoMode( true );
			const off = () => {

				if ( app.ui.ui._photo ) return setTimeout( off, 300 );
				this.show( 'settings' );

			};
			setTimeout( off, 500 );

		} ) );
		adv.append( ao );
		box.append( adv );
		// the career is saved in this browser after every change; a save code takes it to another one
		const bk = h( 'div', 'ws-set-row' );
		bk.append( h( 'span', '', 'Save backup' ) );
		const bo = h( 'div', 'ws-styles' );
		bo.append( this.btn( 'Copy save code', 'chip', async () => {

			const code = st.exportCode();
			try {

				await navigator.clipboard.writeText( code );
				this.toast( 'Save code copied: paste it into Restore on any browser or device' );

			} catch ( e ) {

				window.prompt( 'Your save code (copy it somewhere safe):', code );

			}

		} ) );
		bo.append( this.btn( 'Restore from code', 'chip', () => {

			const code = window.prompt( 'Paste a Wake Splash save code. This replaces the career in this browser.' );
			if ( ! code ) return;
			try {

				st.importCode( code );
				g.setPlayerCraft( st.selected, { place: true } );
				this.toast( `Career restored: ${ st.name || 'racer' }, ${ st.rank.name }, ${ money( st.money ) }` );
				this.show( 'main' );

			} catch ( e ) {

				this.toast( e.message );

			}

		} ) );
		bk.append( bo );
		box.append( bk );
		const rs = h( 'div', 'ws-set-row' );
		rs.append( h( 'span', '', 'Career' ) );
		rs.append( this.btn( 'Reset career', 'ghost danger small', () => {

			if ( ! confirm( 'Start the career again from scratch? Your money, garage and results are wiped.' ) ) return;
			st.reset();
			st.save();
			g.setPlayerCraft( st.selected, { place: true } );
			this.show( 'main' );

		} ) );
		box.append( rs );
		box.append( h( 'div', 'ws-help', `
			<b>Controls</b>
			<span><kbd>W</kbd>/<kbd>↑</kbd> throttle · <kbd>S</kbd>/<kbd>↓</kbd> brake &amp; reverse · <kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
			<span><kbd>Shift</kbd> nitrous · <kbd>Q</kbd>/<kbd>E</kbd> trim down / up · <kbd>C</kbd> camera · <kbd>B</kbd> look back · <kbd>R</kbd> back on the course · <kbd>Esc</kbd> pause</span>
			<span>Gamepad: RT throttle · LT brake · stick steer · A nitrous · LB/RB trim · Y camera · X reset · Start pause</span>
			<span>Trim the bow <b>down</b> for the launch and the corners, <b>up</b> on the straights for top speed. Jet skis only steer with throttle on.</span>` ) );
		el.append( box );

	}

	// ---------------------------------------------------------------- career stats

	screen_stats( el ) {

		const st = this.state;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Career Stats' ) );
		el.append( head );
		const wrap = h( 'div', 'ws-stats' );
		const left = h( 'div', 'ws-stats-col' );
		left.append( this.rankCard() );
		const ladder = h( 'div', 'ws-ladder ws-glass' );
		ladder.innerHTML = '<div class="ws-card-kicker">The ladder</div>' + RANKS.map( ( r, i ) => `<div class="ws-ladder-row${ st.rep >= r.rep ? ' done' : '' }${ st.rank.index === i ? ' me' : '' }"><i style="background:${ r.color }"></i><b>${ r.name }</b><span>${ r.rep } rep</span></div>` ).join( '' );
		left.append( ladder );
		const tot = h( 'div', 'ws-ladder ws-glass' );
		const S = st.stats;
		tot.innerHTML = `<div class="ws-card-kicker">Totals</div>
			<div class="ws-kv"><span>Races</span><b>${ S.races }</b></div><div class="ws-kv"><span>Wins</span><b>${ S.wins }</b></div>
			<div class="ws-kv"><span>Podiums</span><b>${ S.podiums }</b></div><div class="ws-kv"><span>Time-trial medals</span><b>${ S.medals || 0 }</b></div>
			<div class="ws-kv"><span>Prize money</span><b>${ money( S.earned ) }</b></div><div class="ws-kv"><span>Peak rating</span><b>${ st.peakRating }</b></div>
			<div class="ws-kv"><span>On the water</span><b>${ ( S.distance / 1609.34 ).toFixed( 1 ) } mi</b></div>`;
		left.append( tot );
		const right = h( 'div', 'ws-stats-col wide' );
		const cls = h( 'div', 'ws-ladder ws-glass' );
		cls.innerHTML = '<div class="ws-card-kicker">By class</div><div class="ws-cls-row hd"><span>Class</span><span>Races</span><span>Wins</span><span>Podiums</span><span>Prize money</span></div>' + Object.entries( CLASSES ).map( ( [ k, c ] ) => {

			const b = st.byClass[ k ] || { races: 0, wins: 0, podiums: 0, earned: 0 };
			return `<div class="ws-cls-row"><span><i style="background:${ c.color }"></i>${ c.name }</span><span>${ b.races }</span><span>${ b.wins }</span><span>${ b.podiums }</span><span>${ money( b.earned ) }</span></div>`;

		} ).join( '' );
		right.append( cls );
		const rec = h( 'div', 'ws-ladder ws-glass' );
		const recs = Object.entries( st.records );
		rec.innerHTML = '<div class="ws-card-kicker">Lap records</div>' + ( recs.length ? recs.map( ( [ key, t ] ) => {

			const [ tr, c ] = key.split( ':' );
			const [ id, rev ] = tr.split( '@' );
			return `<div class="ws-kv"><span>${ TRACKS[ id ] ? TRACKS[ id ].name : id }${ rev ? ' (reverse)' : '' } · ${ CLASSES[ c ] ? CLASSES[ c ].name : c }</span><b>${ fmt( t ) }</b></div>`;

		} ).join( '' ) : '<p class="ws-note">Finish a race to set your first lap record.</p>' );
		right.append( rec );
		const hist = h( 'div', 'ws-ladder ws-glass' );
		hist.innerHTML = '<div class="ws-card-kicker">Recent races</div>' + ( st.history.length ? st.history.slice( 0, 12 ).map( ( r ) => `<div class="ws-hist"><span>${ new Date( r.t ).toLocaleDateString() }</span><b>${ esc( r.event || '' ) }</b><span>${ r.medal ? [ '', '🥇', '🥈', '🥉' ][ r.medal ] : r.place ? `${ ordinal( r.place ) }/${ r.field }` : '' }</span><span class="m">${ money( r.prize ) }</span><span>+${ r.repGain || 0 } rep</span></div>` ).join( '' ) : '<p class="ws-note">No races yet. Your results are kept here.</p>' );
		right.append( hist );
		wrap.append( left, right );
		el.append( wrap );

	}

	// the results' leaderboard line: posting, your new place, or an invitation to join
	boardUpdate( R, el = null ) {

		const host = el || ( this.screen === 'results' && this.screenEl.querySelector( '.ws-res-saved' ) );
		if ( ! host ) return;
		const span = host.querySelector( '.ws-res-board' );
		const B = R.board;
		if ( ! B ) {

			if ( ! this.game.board.joined && ! host.querySelector( '.ws-res-join' ) ) host.append( this.btn( 'Join the online leaderboard', 'chip ws-res-join', () => this.show( 'leaderboard' ) ) );
			span.textContent = '';

		} else if ( B.pending ) span.textContent = ' · posting to the leaderboard…';
		else if ( B.error ) span.textContent = ` · leaderboard: ${ B.error }`;
		else span.innerHTML = ` · leaderboard <b>#${ B.position }</b> of ${ B.total }`;

	}

	// ---------------------------------------------------------------- leaderboard

	screen_leaderboard( el ) {

		const st = this.state, board = this.game.board;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Leaderboard' ) );
		el.append( head );
		const wrap = h( 'div', 'ws-lb' );
		// joining: a racer name, and what goes up
		const join = h( 'div', 'ws-lb-join ws-glass' );
		if ( board.joined ) {

			join.innerHTML = `<div><div class="ws-card-kicker">Online</div><p>Racing as <b>${ esc( st.name ) }</b> #${ st.number }. Your entry updates after every race, and moves with your save code to other devices.</p></div>`;
			join.append( this.btn( 'Leave the board', 'chip', () => {

				board.leave();
				this.toast( 'You’ve left the leaderboard. Your entry stays as it was; rejoin any time.' );
				this.show( 'leaderboard' );

			} ) );

		} else {

			join.innerHTML = `<div><div class="ws-card-kicker">Join the online leaderboard</div><p>Pick a racer name. It posts your name, number, rank, rating, race stats and best laps. Nothing personal is sent.</p></div>
				<div class="ws-lb-form"><input class="ws-lb-name" maxlength="16" placeholder="Racer name" value="${ esc( st.name ) }"/></div>`;
			const input = join.querySelector( '.ws-lb-name' );
			const go = this.btn( 'Join', 'chip on', async () => {

				go.disabled = true;
				try {

					const r = await board.join( input.value );
					this.toast( `You’re on the board: #${ r.position } of ${ r.total }` );
					if ( this.screen === 'leaderboard' ) this.show( 'leaderboard' );

				} catch ( e ) {

					this.toast( e.message );
					go.disabled = false;

				}

			} );
			input.addEventListener( 'keydown', ( e ) => {

				e.stopPropagation();
				if ( e.key === 'Enter' ) go.click();

			} );
			join.querySelector( '.ws-lb-form' ).append( go );

		}

		wrap.append( join );
		// the boards
		const tabs = h( 'div', 'ws-tabs small' );
		const TABS = [ [ 'rating', 'Rating' ], [ 'rep', 'Reputation' ], [ 'laps', 'Lap times' ] ];
		if ( ! this.lbTab ) this.lbTab = 'rating';
		for ( const [ k, name ] of TABS ) tabs.append( this.btn( name, 'tab' + ( k === this.lbTab ? ' on' : '' ), () => {

			this.lbTab = k;
			this.show( 'leaderboard' );

		} ) );
		tabs.append( this.btn( '↻ Refresh', 'tab', () => this.show( 'leaderboard' ) ) );
		wrap.append( tabs );
		const panel = h( 'div', 'ws-lb-board ws-glass' );
		panel.innerHTML = '<p class="ws-note">Loading…</p>';
		wrap.append( panel );
		el.append( wrap );
		const token = this._lbToken = ( this._lbToken || 0 ) + 1;
		const live = () => this.screen === 'leaderboard' && this._lbToken === token;
		const failed = ( e ) => {

			if ( ! live() ) return;
			panel.innerHTML = `<p class="ws-note">${ esc( e.message ) }</p>`;
			panel.append( this.btn( 'Try again', 'chip', () => this.show( 'leaderboard' ) ) );

		};

		const trackName = ( key ) => {

			const [ tr, c ] = key.split( ':' );
			const [ id, rev ] = tr.split( '@' );
			return `${ TRACKS[ id ] ? TRACKS[ id ].name : id }${ rev ? ' (reverse)' : '' } · ${ CLASSES[ c ] ? CLASSES[ c ].name : c }`;

		};

		const row = ( r, cols, cls = '' ) => `<div class="ws-lb-row${ cls }${ r.me ? ' me' : '' }"><span class="p">${ r.position }</span><span class="n">${ r.number }</span><span class="nm">${ esc( r.name ) }${ r.me ? ' <em>you</em>' : '' }</span>${ cols.map( ( c ) => `<span>${ c }</span>` ).join( '' ) }</div>`;
		if ( this.lbTab !== 'laps' ) {

			const by = this.lbTab;
			board.top( by ).then( ( d ) => {

				if ( ! live() ) return;
				const hd = `<div class="ws-lb-row hd"><span>#</span><span class="n">No.</span><span>Racer</span><span>Rank</span><span>${ by === 'rep' ? 'Rep' : 'Rating' }</span><span>Races</span><span>Wins</span></div>`;
				const cols = ( r ) => [ esc( r.rank ), `<b>${ by === 'rep' ? r.rep : r.rating }</b>`, r.races, r.wins ];
				panel.innerHTML = `<div class="ws-card-kicker">${ by === 'rep' ? 'By reputation' : 'By rating' } · ${ d.total } racer${ d.total === 1 ? '' : 's' }</div>` + ( d.rows.length
					? hd + d.rows.map( ( r ) => row( r, cols( r ) ) ).join( '' ) + ( d.you ? '<div class="ws-lb-gap">⋯</div>' + row( d.you, cols( d.you ) ) : '' )
					: '<p class="ws-note">No one on the board yet. Join and race to be the first.</p>' );

			} ).catch( failed );

		} else {

			board.tracks().then( ( d ) => {

				if ( ! live() ) return;
				const keys = [ ...new Set( [ ...d.tracks.map( ( t ) => t.track ), ...Object.keys( st.records ) ] ) ];
				if ( ! keys.length ) {

					panel.innerHTML = '<p class="ws-note">No lap times posted yet. Join and race to set the first.</p>';
					return;

				}

				if ( ! keys.includes( this.lbTrack ) ) this.lbTrack = keys[ 0 ];
				panel.innerHTML = `<div class="ws-lb-pick"><span class="ws-card-kicker">Course</span><select class="ws-lb-track">${ keys.map( ( k ) => `<option value="${ esc( k ) }"${ k === this.lbTrack ? ' selected' : '' }>${ esc( trackName( k ) ) }</option>` ).join( '' ) }</select></div><div class="ws-lb-laps"><p class="ws-note">Loading…</p></div>`;
				const list = panel.querySelector( '.ws-lb-laps' );
				const load = () => board.laps( this.lbTrack ).then( ( L ) => {

					if ( ! live() ) return;
					const hd = '<div class="ws-lb-row laps hd"><span>#</span><span class="n">No.</span><span>Racer</span><span>Rank</span><span>Best lap</span></div>';
					const cols = ( r ) => [ esc( r.rank ), `<b>${ fmt( r.time ) }</b>` ];
					const mine = st.records[ this.lbTrack ];
					list.innerHTML = ( L.rows.length
						? hd + L.rows.map( ( r ) => row( r, cols( r ), ' laps' ) ).join( '' ) + ( L.you ? '<div class="ws-lb-gap">⋯</div>' + row( L.you, cols( L.you ), ' laps' ) : '' )
						: '<p class="ws-note">No one has posted a lap here yet.</p>' ) + ( mine && ! board.joined ? `<p class="ws-note">Your best here: <b>${ fmt( mine ) }</b>. Join to post it.</p>` : '' );

				} ).catch( failed );
				panel.querySelector( '.ws-lb-track' ).addEventListener( 'change', ( e ) => {

					this.lbTrack = e.target.value;
					list.innerHTML = '<p class="ws-note">Loading…</p>';
					load();

				} );
				load();

			} ).catch( failed );

		}

	}

	// ---------------------------------------------------------------- pause

	screen_pause( el ) {

		const g = this.game;
		const box = h( 'div', 'ws-pause ws-glass' );
		box.append( h( 'h2', '', 'Paused' ) );
		box.append( this.btn( 'Resume', 'primary big', () => g.togglePause( false ) ) );
		if ( g.race ) box.append( this.btn( 'Restart race', 'big', () => {

			g.paused = false;
			g.restartRace();

		} ) );
		if ( g.mode === 'free' ) box.append( this.btn( 'Back on the water (R)', 'big', () => {

			g.togglePause( false );
			g.respawn();

		} ) );
		box.append( this.btn( g.race ? 'Retire to the menu' : 'Back to the menu', 'big ghost', () => g.toMenu() ) );
		box.append( h( 'div', 'ws-help', '<span><kbd>W</kbd><kbd>S</kbd> throttle · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>Shift</kbd> nitrous · <kbd>Q</kbd><kbd>E</kbd> trim · <kbd>C</kbd> camera · <kbd>R</kbd> reset</span>' ) );
		el.append( box );

	}

	// ---------------------------------------------------------------- results

	screen_results( el, R ) {

		const g = this.game;
		const race = g.race;
		const box = h( 'div', 'ws-results ws-glass' );
		const ev = race ? race.ev : null;
		box.append( h( 'div', 'ws-res-kicker', ev ? `${ ev.name } · ${ TRACKS[ ev.track ].name }` : 'Results' ) );
		const trial = R.format === 'timetrial';
		const title = trial ? [ 'No medal', 'Gold medal!', 'Silver medal', 'Bronze medal' ][ R.medal || 0 ]
			: R.eliminated ? `Eliminated · ${ ordinal( R.place ) }` : R.place === 1 ? 'You win!' : `${ ordinal( R.place ) } place`;
		box.append( h( 'h2', 'ws-res-title', title ) );
		if ( trial && R.targets ) box.append( h( 'div', 'ws-res-targets', [ [ 'Gold', R.targets.gold, 1 ], [ 'Silver', R.targets.silver, 2 ], [ 'Bronze', R.targets.bronze, 3 ] ].map( ( [ n, t, m ] ) => `<span class="${ R.medal && R.medal <= m ? 'got' : '' }">${ n } <b>${ fmt( t ) }</b></span>` ).join( '' ) + `<span>You <b>${ fmt( R.time ) }</b></span>` ) );
		const lead = R.order[ 0 ];
		const table = h( 'div', 'ws-res-table' );
		R.order.forEach( ( r, i ) => {

			const t = r.finishTime + ( r.penalty || 0 );
			const gap = r.eliminated ? `Out · lap ${ r.elimLap || '?' }` : i === 0 ? fmt( t ) : `+${ ( t - lead.finishTime - ( lead.penalty || 0 ) ).toFixed( 2 ) }`;
			const veh = r.isPlayer ? VEHICLES[ g._craftId ] : r.def;
			table.append( h( 'div', 'ws-res-row' + ( r.isPlayer ? ' me' : '' ), `<span class="p">${ i + 1 }</span><span class="n">${ r.number }</span><span class="nm">${ esc( r.isPlayer ? ( r.name || 'You' ) : r.name ) }</span><span class="v">${ veh ? veh.name : '' }</span><span class="t">${ gap }${ r.estimated ? '*' : '' }</span>` ) );

		} );
		box.append( table );
		const sum = h( 'div', 'ws-res-sum' );
		sum.innerHTML = `
			<span>Prize <b>${ money( R.prize ) }</b></span>
			<span>Entry <b>-${ money( R.entry ) }</b></span>
			<span>Best lap <b>${ fmt( R.bestLap ) }</b>${ R.lapRecord ? ' <em>RECORD!</em>' : R.prevRecord ? ` <small>record ${ fmt( R.prevRecord ) }</small>` : '' }</span>
			${ R.missed ? `<span>Missed gates <b>${ R.missed } (+${ R.penalty }s)</b></span>` : '' }
			<span>Reputation <b>+${ R.repGain || 0 }</b>${ R.firstWin ? ' <em>FIRST WIN!</em>' : '' }</span>
			${ trial ? '' : `<span>Rating <b>${ this.state.rating }</b> <small class="${ ( R.ratingDelta || 0 ) >= 0 ? 'up' : 'down' }">${ ( R.ratingDelta || 0 ) >= 0 ? '+' : '' }${ R.ratingDelta || 0 }</small></span>` }`;
		box.append( sum );
		if ( R.rankUp ) box.append( h( 'div', 'ws-rankup', `<span>Rank up!</span><b style="color:${ R.rankUp.color }">${ R.rankUp.name }</b><small>New events are open in the career.</small>` ) );
		const saved = h( 'div', 'ws-res-saved', '✓ Career saved<span class="ws-res-board"></span>' );
		box.append( saved );
		this.boardUpdate( R, saved );
		const act = h( 'div', 'ws-res-act' );
		act.append( this.btn( 'Continue', 'primary', () => g.toMenu() ) );
		act.append( this.btn( `Race again · ${ money( ev ? ev.entry : 0 ) }`, 'ghost', async () => {

			if ( this.state.money < ev.entry ) return this.toast( 'Not enough money for the entry fee' );
			await g.startEvent( ev );

		} ) );
		box.append( act );
		el.append( box );

	}

}
