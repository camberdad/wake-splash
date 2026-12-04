import { VEHICLES, VEHICLE_ORDER, CLASSES, LIVERY_STYLES, PAINT_SWATCHES } from './Vehicles.js';
import { TRACKS } from './Tracks.js';
import { FORMATS, RANKS, rankFor, TRACK_REGION } from './Events.js';
import { REGIONS, REGION, SERIES, SERIES_BY_ID, SPONSORS, SPONSOR_BY_ID, GOAL_TEXT, TARGET_TEXT, RIDE_EVERY_KM, regionEvents, regionOpen, regionProgress, seriesStandings, seriesRoster, sponsorClasses, sponsorZone } from './Career.js';
import { DOCKS, DOCK_BY_ID, makeOffers, fmtTime } from './Deliveries.js';
import { cleanName } from './Leaderboard.js';
import { CoursePath } from './Course.js';
import { UPGRADES, UPGRADE_ORDER, craftStats, statBars, upgradeAllowed } from './Upgrades.js';
import { fmt, ordinal, netPrize } from './RaceGame.js';
import { mpQuick, mpCreate, mpRooms, mpInfo, cleanCode, netApi } from './Net.js';
import { VERSION } from '../version.js';

// The menus over the live 3D scene (your craft turning in the showroom behind them):
//   main      career, garage, dealership, free ride, settings; your money, reputation and craft
//   events    the career: the island map and its regions; a region's championships and events (track,
//             laps, conditions, prizes, your best); your sponsor
//   series    a championship: its rounds, the standings, start / next round / restart
//   sponsors  your contract and the offers
//   garage    your craft: choose one, fit performance parts, paint it, sell it
//   dealer    every craft for sale: stats, preview it in the water, take a test ride, buy it
//   settings  difficulty, units, camera, sound, graphics; reset the career
//   welcome   a new career: pick your racer name (it goes on the online leaderboard)
//   jobs      the optional delivery side jobs: the docks, offers, your delivery stats
//   pause     resume, restart, quit (in a race / free ride), abandon a delivery
//   results   the finishing order, times, your prize
//   online    online racing: a quick race, a private room, a room by its code, the open rooms
//   netlobby  a room: who's in it, their craft, ready; the host picks the course and starts
//   netresults an online race's order and your prize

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
		root.addEventListener( 'keydown', ( e ) => {

			e.stopPropagation();
			// Tab / Esc in the home menu over free ride: back to the water
			if ( this.game.homeOpen && ( e.code === 'Tab' || ( e.code === 'Escape' && this.screen === 'main' ) ) && ! /INPUT|SELECT|TEXTAREA/.test( e.target.tagName ) ) {

				e.preventDefault();
				this.game.toggleHome( false );

			}

		} );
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

		// a new career names its racer first
		if ( ! this.state.name && screen !== 'welcome' && screen !== 'pause' && screen !== 'results' ) screen = 'welcome';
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
		if ( g.homeOpen ) nav.append( this.btn( '<b>Back to the water</b><span>Carry on where you were · Tab</span>', 'big go', () => g.toggleHome( false ) ) );
		nav.append(
			this.btn( '<b>Career</b><span>Race round the island: regions, championships, sponsors</span>', 'big primary', () => this.show( 'events' ) ),
			this.btn( '<b>Side Jobs <i class="ws-tag">Career option</i></b><span>Optional deliveries round the island for extra cash</span>', 'big career-extra', () => this.show( 'jobs' ) ),
			this.btn( '<b>Online Race <i class="ws-tag live">Live</i></b><span>Race other players: a quick race, or a room with a code</span>', 'big online', () => this.show( g.net ? 'netlobby' : 'online' ) ),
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

			const n = cleanName( e.target.value );
			if ( n.length < 2 ) {

				e.target.value = st.name;
				return this.toast( 'A racer name needs 2 to 16 letters' );

			}

			st.name = e.target.value = n;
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
				${ this.bar( 'Top speed', bars.speed ) }${ this.bar( 'Acceleration', bars.accel ) }${ this.bar( 'Handling', bars.handling ) }${ this.bar( 'Nitrous', bars.boost ) }${ this.bar( 'Toughness', Math.min( 1, ( def.tough || 1 ) / 1.6 ) ) }${ this.bar( `Cargo · ${ def.cargo ?? 1 } slot${ ( def.cargo ?? 1 ) === 1 ? '' : 's' }`, Math.min( 1, ( def.cargo ?? 1 ) / 6 ) ) }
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

		const st = this.state;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Career' ) );
		const c = st.sponsor, sp = c && SPONSOR_BY_ID[ c.id ];
		head.append( this.btn( sp ? `<i style="background:${ sp.color }"></i>${ esc( sp.name ) } · ${ c.left } race${ c.left === 1 ? '' : 's' } left` : '💼 Find a sponsor', 'chip ws-head-chip' + ( sp ? '' : ' on' ), () => this.show( 'sponsors' ) ) );
		el.append( head );
		if ( ! this.region || ! regionOpen( st, this.region ) ) this.region = 'harbour';
		const R = REGION[ this.region ];
		const body = h( 'div', 'ws-career' );
		// ---- the island
		const left = h( 'div', 'ws-career-left' );
		const mapBox = h( 'div', 'ws-cmap ws-glass' );
		const cv = h( 'canvas', 'ws-cmap-c' );
		cv.width = cv.height = 460;
		mapBox.append( cv );
		const open = REGIONS.filter( ( r ) => regionOpen( st, r.id ) ).length;
		const troph = Object.values( st.trophies ).filter( ( v ) => v <= 3 ).length;
		mapBox.append( h( 'div', 'ws-cmap-key', `<span>${ open }/${ REGIONS.length } regions open</span><span>🏆 ${ troph }/${ SERIES.length } championships</span>` ) );
		left.append( mapBox );
		this.drawCareerMap( cv );
		cv.addEventListener( 'click', ( e ) => {

			const b = cv.getBoundingClientRect();
			const x = ( e.clientX - b.left ) * cv.width / b.width, y = ( e.clientY - b.top ) * cv.height / b.height;
			let hit = null, best = 30;
			for ( const r of REGIONS ) {

				const [ px, py ] = this._mapXY( r.at[ 0 ], r.at[ 1 ], cv.width );
				const d = Math.hypot( px - x, py - y );
				if ( d < best ) {

					best = d;
					hit = r;

				}

			}

			if ( hit ) this.pickRegion( hit.id );

		} );
		const list = h( 'div', 'ws-cregions' );
		for ( const r of REGIONS ) {

			const isOpen = regionOpen( st, r.id ), pr = regionProgress( st, r.id );
			list.append( this.btn( `<i style="background:${ r.color }"></i>${ r.name }${ isOpen ? ` <em>${ pr.won + pr.titles }/${ pr.total }</em>` : ' <em>🔒</em>' }`, 'chip' + ( r.id === this.region ? ' on' : '' ) + ( isOpen ? '' : ' dim' ), () => this.pickRegion( r.id ) ) );

		}

		left.append( list );
		body.append( left );
		// ---- the region
		const right = h( 'div', 'ws-career-right' );
		const pr = regionProgress( st, R.id );
		const rh = h( 'div', 'ws-region ws-glass' );
		rh.innerHTML = `
			<div class="ws-region-top"><i style="background:${ R.color }"></i><b>${ R.name }</b><span>${ pr.won } / ${ pr.events } events won · ${ pr.titles } / ${ pr.series } titles</span></div>
			<p>${ R.blurb }</p>
			<div class="ws-rank-bar"><i style="width:${ ( pr.frac * 100 ).toFixed( 0 ) }%;background:${ R.color }"></i></div>`;
		right.append( rh );
		// classes raced here
		const evs = regionEvents( R.id ), sers = SERIES.filter( ( x ) => x.region === R.id );
		const here = Object.keys( CLASSES ).filter( ( k ) => evs.some( ( e ) => e.class === k ) || sers.some( ( x ) => x.class === k ) );
		const owned = new Set( Object.keys( st.garage ).map( ( id ) => VEHICLES[ id ].class ) );
		if ( this.eventClass !== 'all' && ! here.includes( this.eventClass ) ) this.eventClass = here.includes( VEHICLES[ st.selected ].class ) ? VEHICLES[ st.selected ].class : 'all';
		const tabs = h( 'div', 'ws-tabs small' );
		tabs.append( this.btn( 'All', 'tab' + ( this.eventClass === 'all' ? ' on' : '' ), () => {

			this.eventClass = 'all';
			this.show( 'events' );

		} ) );
		for ( const k of here ) tabs.append( this.btn( `<i style="background:${ CLASSES[ k ].color }"></i>${ CLASSES[ k ].name }${ owned.has( k ) ? '' : ' <em>🔒</em>' }`, 'tab' + ( k === this.eventClass ? ' on' : '' ), () => {

			this.eventClass = k;
			this.show( 'events' );

		} ) );
		right.append( tabs );
		const show = ( e ) => this.eventClass === 'all' || e.class === this.eventClass;
		const list2 = h( 'div', 'ws-events' );
		const shownSeries = sers.filter( show );
		if ( shownSeries.length ) {

			list2.append( h( 'div', 'ws-sect', 'Championships' ) );
			for ( const x of shownSeries ) list2.append( this.seriesCard( x ) );

		}

		const shown = evs.filter( show );
		const endu = shown.filter( ( e ) => e.format === 'endurance' ), rest = shown.filter( ( e ) => e.format !== 'endurance' );
		if ( rest.length ) list2.append( h( 'div', 'ws-sect', 'Events' ) );
		for ( const ev of rest ) list2.append( this.eventCard( ev ) );
		if ( endu.length ) list2.append( h( 'div', 'ws-sect', 'Endurance' ) );
		for ( const ev of endu ) list2.append( this.eventCard( ev ) );
		if ( ! shown.length && ! shownSeries.length ) list2.append( h( 'p', 'ws-note', 'Nothing for this class here.' ) );
		right.append( list2 );
		body.append( right );
		el.append( body );

	}

	pickRegion( id ) {

		const r = REGION[ id ];
		if ( ! regionOpen( this.state, id ) ) {

			const need = rankFor( r.rep );
			return this.toast( `${ r.name } opens at ${ need.name } (${ r.rep } rep)` );

		}

		this.region = id;
		this.show( 'events' );

	}

	// the island map: world x, z to canvas pixels
	_mapXY( x, z, W ) {

		const X0 = - 1150, Z0 = - 1170, SPAN = 2300;
		return [ ( x - X0 ) / SPAN * W, ( z - Z0 ) / SPAN * W ];

	}

	coursePath( id ) {

		const c = this._paths || ( this._paths = {} );
		if ( ! c[ id ] ) c[ id ] = new CoursePath( TRACKS[ id ], this.game.app.terrainData );
		return c[ id ];

	}

	drawCareerMap( cv ) {

		const st = this.state, W = cv.width, ctx = cv.getContext( '2d' );
		// the sea and the island from the terrain's heights (drawn once)
		if ( ! this._mapImg ) {

			const N = 200, img = document.createElement( 'canvas' );
			img.width = img.height = N;
			const ic = img.getContext( '2d' ), data = ic.createImageData( N, N );
			const T = this.game.app.terrainData;
			for ( let j = 0; j < N; j ++ ) for ( let i = 0; i < N; i ++ ) {

				const x = - 1150 + ( i + 0.5 ) / N * 2300, z = - 1170 + ( j + 0.5 ) / N * 2300;
				const hgt = T ? T.heightAt( x, z ) : - 30;
				let r, g, b;
				if ( hgt > 6 ) {

					const k = Math.min( 1, ( hgt - 6 ) / 90 );
					r = 52 + 60 * k; g = 96 + 40 * k; b = 58 + 40 * k;

				} else if ( hgt > 0 ) {

					r = 214; g = 200; b = 150;

				} else {

					const k = Math.min( 1, - hgt / 28 );
					r = 40 * ( 1 - k ) + 6; g = 170 * ( 1 - k ) + 38; b = 200 * ( 1 - k ) + 78;

				}

				const o = ( j * N + i ) * 4;
				data.data[ o ] = r; data.data[ o + 1 ] = g; data.data[ o + 2 ] = b; data.data[ o + 3 ] = 255;

			}

			ic.putImageData( data, 0, 0 );
			this._mapImg = img;

		}

		ctx.imageSmoothingEnabled = true;
		ctx.drawImage( this._mapImg, 0, 0, W, W );
		// the courses: every region's faintly, this region's bright
		ctx.lineJoin = 'round';
		for ( const pass of [ 0, 1 ] ) for ( const [ tid, reg ] of Object.entries( TRACK_REGION ) ) {

			const on = reg === this.region;
			if ( ( pass === 1 ) !== on ) continue;
			const path = this.coursePath( tid );
			ctx.beginPath();
			for ( let k = 0; k < path.n; k += 4 ) {

				const [ x, y ] = this._mapXY( path.x[ k ], path.z[ k ], W );
				k === 0 ? ctx.moveTo( x, y ) : ctx.lineTo( x, y );

			}

			if ( path.loop ) ctx.closePath();
			ctx.strokeStyle = on ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.16)';
			ctx.lineWidth = on ? 5 : 1.5;
			ctx.stroke();
			if ( on ) {

				ctx.strokeStyle = REGION[ reg ].color;
				ctx.lineWidth = 2.5;
				ctx.stroke();

			}

		}

		// the regions
		ctx.textAlign = 'center';
		for ( const r of REGIONS ) {

			const [ x, y ] = this._mapXY( r.at[ 0 ], r.at[ 1 ], W );
			const isOpen = regionOpen( st, r.id ), sel = r.id === this.region, pr = regionProgress( st, r.id );
			ctx.beginPath();
			ctx.arc( x, y, sel ? 15 : 12, 0, Math.PI * 2 );
			ctx.fillStyle = isOpen ? r.color : 'rgba(40,46,56,0.9)';
			ctx.fill();
			ctx.lineWidth = sel ? 3 : 1.5;
			ctx.strokeStyle = sel ? '#fff' : 'rgba(0,0,0,0.6)';
			ctx.stroke();
			// progress round the marker
			if ( isOpen && pr.frac > 0 ) {

				ctx.beginPath();
				ctx.arc( x, y, ( sel ? 15 : 12 ) + 4, - Math.PI / 2, - Math.PI / 2 + Math.PI * 2 * pr.frac );
				ctx.strokeStyle = '#ffd23f';
				ctx.lineWidth = 3;
				ctx.stroke();

			}

			ctx.font = '600 12px system-ui, sans-serif';
			ctx.fillStyle = isOpen ? '#10141a' : '#9aa6b4';
			ctx.fillText( isOpen ? String( pr.won + pr.titles ) : '🔒', x, y + 4 );
			ctx.font = `700 ${ sel ? 14 : 12 }px system-ui, sans-serif`;
			ctx.lineWidth = 3;
			ctx.strokeStyle = 'rgba(0,0,0,0.75)';
			const ly = y + ( r.at[ 1 ] < - 900 ? - 22 : 30 );
			ctx.strokeText( r.name, x, ly );
			ctx.fillStyle = isOpen ? '#fff' : '#9aa6b4';
			ctx.fillText( r.name, x, ly );

		}

	}

	// a championship's card in its region
	seriesCard( x ) {

		const st = this.state, prog = st.series[ x.id ];
		const locked = st.rep < x.rep;
		const elig = Object.keys( st.garage ).filter( ( id ) => VEHICLES[ id ].class === x.class );
		const cls = CLASSES[ x.class ];
		const tro = st.trophies[ x.id ];
		const card = h( 'div', 'ws-event ws-series ws-glass' + ( locked ? ' locked' : '' ) );
		let status = '';
		if ( prog && prog.done ) status = `Finished ${ ordinal( prog.final ) } · ${ prog.points.__you } pts`;
		else if ( prog ) {

			const pos = seriesStandings( prog ).findIndex( ( r ) => r.you ) + 1;
			status = `Round ${ prog.round + 1 } of ${ x.rounds.length } next · ${ prog.points.__you } pts · ${ ordinal( pos ) } in the standings`;

		}

		card.innerHTML = `
			<div class="ws-ev-top"><b>${ x.name }</b><span class="ws-medal">${ tro ? [ '', '🏆', '🥈', '🥉' ][ tro ] : '' }</span></div>
			<div class="ws-ev-tags"><span class="ws-fmt ws-fmt-series">Championship</span><span class="ws-fmt" style="--c:${ cls.color }">${ cls.name }</span><span class="ws-fmt">${ x.rounds.length } rounds</span>${ x.rounds.some( ( r ) => r[ 2 ] && r[ 2 ].format === 'endurance' ) ? '<span class="ws-fmt ws-fmt-endurance">Endurance final</span>' : '' }</div>
			<div class="ws-ev-track">${ x.rounds.map( ( [ t, , o = {} ] ) => `${ TRACKS[ t ].name }${ o.reverse ? ' (rev)' : '' }` ).join( ' → ' ) }</div>
			<p>${ x.blurb } ${ x.field - 1 } named rivals, the same all season; points 25-18-15-12-10-8.</p>
			<div class="ws-ev-money"><span>Title <b>${ money( x.purse[ 0 ] ) }</b></span><span>2nd <b>${ money( x.purse[ 1 ] ) }</b></span><span>Round win <b>${ money( x.events[ 0 ].prizes[ 0 ] ) }</b></span></div>
			${ status ? `<div class="ws-ev-best">${ status }</div>` : '' }`;
		const act = h( 'div', 'ws-ev-act' );
		if ( locked ) act.append( h( 'span', 'ws-lock', `🔒 Rank: <b style="color:${ rankFor( x.rep ).color }">${ rankFor( x.rep ).name }</b> (${ x.rep } rep)` ) );
		else if ( ! elig.length ) act.append( this.btn( `Buy a ${ cls.name }`, 'small', () => {

			this.dealerClass = x.class;
			this.show( 'dealer' );

		} ) );
		else act.append( this.btn( prog && ! prog.done ? `Round ${ prog.round + 1 }` : prog ? 'View' : 'Enter', 'primary', () => this.show( 'series', x.id ) ) );
		card.append( act );
		return card;

	}

	eventCard( ev ) {

		const st = this.state, g = this.game;
		const t = TRACKS[ ev.track ];
		const cls = CLASSES[ ev.class ];
		const elig = Object.keys( st.garage ).filter( ( id ) => VEHICLES[ id ].class === ev.class );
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
		const stops = fmtId === 'endurance' ? ( ev.stops || 1 ) : 0;
		card.innerHTML = `
			<div class="ws-ev-top"><b>${ ev.name }</b><span class="ws-medal">${ medal }</span></div>
			<div class="ws-ev-tags"><span class="ws-fmt ws-fmt-${ fmtId }">${ F.name }</span>${ this.eventClass === 'all' ? `<span class="ws-fmt" style="--c:${ cls.color }">${ cls.name }</span>` : '' }${ ev.reverse ? '<span class="ws-fmt ws-fmt-rev">Reverse</span>' : '' }${ stops ? `<span class="ws-fmt ws-fmt-pit">⛽ ${ stops } stop${ stops > 1 ? 's' : '' }</span>` : '' }</div>
			<div class="ws-ev-track">${ t.name } · ${ lapsTxt } · ${ ( ( t.loop ? ev.laps : 1 ) * this.trackLength( ev.track ) / 1000 ).toFixed( 1 ) } km</div>
			<p>${ fmtId === 'duel' ? `One on one against <b>${ esc( ev.rival || 'a rival' ) }</b>. ` : '' }${ F.blurb } ${ t.blurb }</p>
			<div class="ws-ev-meta">
				<span>${ SEA_ICON[ sea ] || '' } ${ sea }</span><span>☀ ${ hourText( hour ) }</span><span>👥 ${ trial ? 'solo' : ev.field + ' racers' }</span>
			</div>
			<div class="ws-ev-money"><span>${ trial ? 'Gold' : '1st' } <b>${ money( ev.prizes[ 0 ] ) }</b></span>${ ev.prizes[ 1 ] ? `<span>${ trial ? 'Silver' : '2nd' } <b>${ money( ev.prizes[ 1 ] ) }</b></span>` : '' }${ ev.prizes[ 2 ] ? `<span>${ trial ? 'Bronze' : '3rd' } <b>${ money( ev.prizes[ 2 ] ) }</b></span>` : '' }</div>
			${ res && res.bestTime ? `<div class="ws-ev-best">Best: ${ trial ? ( [ 'no medal', 'gold', 'silver', 'bronze' ][ res.medal || 0 ] ) : ordinal( res.best ) } · ${ fmt( res.bestTime ) } · ${ res.wins } win${ res.wins === 1 ? '' : 's' }</div>` : '' }`;
		const act = h( 'div', 'ws-ev-act' );
		if ( locked ) act.append( h( 'span', 'ws-lock', `🔒 Rank: <b style="color:${ need.color }">${ need.name }</b> (${ ev.rep } rep)` ) );
		else if ( ! elig.length ) act.append( this.btn( `Buy a ${ cls.name }`, 'small', () => {

			this.dealerClass = ev.class;
			this.show( 'dealer' );

		} ) );
		else act.append( this.btn( 'Race', 'primary', () => this.race( ev ) ) );
		card.append( act );
		return card;

	}

	async race( ev ) {

		const r = await this.game.startEvent( ev );
		if ( r && r.error ) {

			this.loading( false );
			this.toast( r.error );

		}

	}

	// ---------------------------------------------------------------- a championship

	screen_series( el, id ) {

		const st = this.state, x = SERIES_BY_ID[ id || this.seriesId ];
		if ( ! x ) return this.show( 'events' );
		this.seriesId = x.id;
		const prog = st.series[ x.id ];
		const head = h( 'div', 'ws-head' );
		head.append( this.back( 'events' ), h( 'h2', '', x.name ) );
		el.append( head );
		const wrap = h( 'div', 'ws-series-page' );
		// the rounds
		const rounds = h( 'div', 'ws-ladder ws-glass' );
		const mine = prog ? prog.places.__you || [] : [];
		rounds.innerHTML = `<div class="ws-card-kicker">${ REGION[ x.region ].name } · ${ CLASSES[ x.class ].name } · ${ x.rounds.length } rounds</div><p class="ws-note">${ x.blurb }</p>` + x.events.map( ( ev, i ) => {

			const t = TRACKS[ ev.track ];
			const done = i < mine.length, next = prog && ! prog.done && i === prog.round;
			const what = ev.format === 'endurance' ? `endurance · ${ ev.laps } laps · ⛽ ${ ev.stops || 1 }` : ! t.loop ? 'sprint' : `${ ev.laps } lap${ ev.laps > 1 ? 's' : '' }`;
			return `<div class="ws-round${ done ? ' done' : '' }${ next ? ' next' : '' }"><span class="n">${ i + 1 }</span><b>${ t.name }${ ev.reverse ? ' (reverse)' : '' }</b><span>${ what }</span><span class="r">${ done ? `${ ordinal( mine[ i ] ) } · +${ [ 25, 18, 15, 12, 10, 8, 6, 4, 2, 1 ][ mine[ i ] - 1 ] || 0 }` : next ? '▶ next' : '' }</span></div>`;

		} ).join( '' ) + `<div class="ws-ev-money"><span>Title <b>${ money( x.purse[ 0 ] ) }</b> +${ x.repBonus[ 0 ] } rep</span><span>2nd <b>${ money( x.purse[ 1 ] ) }</b></span><span>3rd <b>${ money( x.purse[ 2 ] ) }</b></span></div>`;
		wrap.append( rounds );
		// the standings
		const tab = h( 'div', 'ws-ladder ws-glass' );
		if ( prog ) {

			const rows = seriesStandings( prog );
			const by = Object.fromEntries( prog.roster.map( ( r ) => [ r.name, r ] ) );
			tab.innerHTML = `<div class="ws-card-kicker">Standings${ prog.done ? ' · final' : ` · after ${ prog.round } of ${ x.rounds.length }` }</div>` + rows.map( ( r, i ) => `<div class="ws-stand${ r.you ? ' me' : '' }"><span class="p">${ i + 1 }</span><span class="n">${ r.you ? st.number : by[ r.name ] ? by[ r.name ].number : '' }</span><b>${ esc( r.you ? ( st.name || 'You' ) : r.name ) }</b><span class="pl">${ r.places.map( ( q ) => q === 1 ? '🥇' : q ).join( ' ' ) }</span><span class="pts">${ r.pts }</span></div>` ).join( '' );

		} else tab.innerHTML = '<div class="ws-card-kicker">Standings</div><p class="ws-note">The field is drawn when you enter: the same rivals race every round, and every place scores.</p>';
		wrap.append( tab );
		el.append( wrap );
		// what next
		const act = h( 'div', 'ws-series-act' );
		const elig = Object.keys( st.garage ).filter( ( vid ) => VEHICLES[ vid ].class === x.class );
		if ( st.rep < x.rep ) act.append( h( 'span', 'ws-lock', `🔒 Rank: ${ rankFor( x.rep ).name } (${ x.rep } rep)` ) );
		else if ( ! elig.length ) act.append( this.btn( `Buy a ${ CLASSES[ x.class ].name }`, 'primary', () => {

			this.dealerClass = x.class;
			this.show( 'dealer' );

		} ) );
		else if ( ! prog || prog.done ) act.append( this.btn( prog ? 'Race the season again' : 'Enter the championship', 'primary big', () => {

			st.seriesStart( x.id, seriesRoster( x, st.number ) );
			this.show( 'series', x.id );

		} ) );
		else {

			const ev = x.events[ prog.round ];
			act.append( this.btn( `<b>Race round ${ prog.round + 1 }</b><span>${ TRACKS[ ev.track ].name }${ ev.format === 'endurance' ? ' · endurance' : '' }</span>`, 'primary big', () => this.race( ev ) ) );
			act.append( this.btn( 'Restart the season', 'ghost danger', () => {

				if ( ! confirm( `Restart the ${ x.name }? Your points so far go, and a new field is drawn.` ) ) return;
				st.seriesStart( x.id, seriesRoster( x, st.number ) );
				this.show( 'series', x.id );

			} ) );

		}

		el.append( act );

	}

	// ---------------------------------------------------------------- sponsors

	screen_sponsors( el ) {

		const st = this.state;
		const head = h( 'div', 'ws-head' );
		head.append( this.back( 'events' ), h( 'h2', '', 'Sponsors' ) );
		el.append( head );
		const goals = ( sp ) => Object.entries( sp.goals ).map( ( [ k, v ] ) => `<li>${ GOAL_TEXT[ k ] }: <b>${ Math.round( v * 100 ) }%</b> of the winner’s prize</li>` ).join( '' );
		const zoneText = ( sp, ride = null ) => {

			const z = sponsorZone( sp );
			const got = ride ? ride.speeds || [] : [];
			return `<div class="ws-sp-zone"><span class="ws-card-kicker">Home zone · ${ z.name }</span>
				<span>Riding there pays <b>${ money( sp.ride.km ) }/km</b>, <b>${ money( sp.ride.every ) }</b> every ${ RIDE_EVERY_KM } km</span>
				<span>Top speed there: ${ sp.ride.speeds.map( ( [ m, v ] ) => `<b class="${ got.includes( m ) ? 'got' : '' }">${ m } mph → ${ money( v ) }</b>` ).join( ' · ' ) }</span></div>`;

		};
		const target = ( sp ) => {

			const [ k, v ] = Object.entries( sp.target ).find( ( [ q ] ) => q !== 'bonus' );
			return [ k, v ];

		};

		const c = st.sponsor, cur = c && SPONSOR_BY_ID[ c.id ];
		if ( cur ) {

			const [ tk, tv ] = target( cur );
			const box = h( 'div', 'ws-sponsor cur ws-glass' );
			box.innerHTML = `
				<div class="ws-card-kicker">Your sponsor</div>
				<div class="ws-sp-name" style="color:${ cur.color }">${ esc( cur.name ) }</div>
				<p>${ cur.blurb }</p>
				<ul>${ goals( cur ) }</ul>
				<div class="ws-ev-money"><span>Races left <b>${ c.left } / ${ cur.races }</b></span><span>Earned <b>${ money( c.earned ) }</b></span><span>Target <b>${ Math.min( c.tally[ tk ], tv ) } / ${ tv } ${ TARGET_TEXT[ tk ] }</b>${ c.hit ? ' ✓' : ` → ${ money( cur.target.bonus ) }` }</span></div>
				${ zoneText( cur, c.ride ) }
				<p class="ws-note">Counts races in ${ sponsorClasses( cur ) }. Zone pay so far: <b>${ money( ( c.ride && c.ride.earned ) || 0 ) }</b> over ${ ( ( ( c.ride && c.ride.m ) || 0 ) / 1000 ).toFixed( 1 ) } km. Their decal is on your craft.</p>`;
			const end = this.btn( 'End the contract', 'ghost danger small', () => {

				if ( ! confirm( `End your contract with ${ cur.name }? You keep what they've paid, and lose the rest.` ) ) return;
				st.dropSponsor();
				this.show( 'sponsors' );

			} );
			box.append( end );
			el.append( box );

		} else el.append( h( 'p', 'ws-note', 'Sign with a sponsor: a signing fee now, a bonus for every race that meets their goals, a big one for hitting their target before the contract runs out, and pay for every kilometre you ride in their home zone (free ride or racing). One at a time; switch whenever you like.' ) );

		const grid = h( 'div', 'ws-sponsors' );
		for ( const sp of SPONSORS ) {

			const [ tk, tv ] = target( sp );
			const locked = st.rep < sp.rep;
			const card = h( 'div', 'ws-sponsor ws-glass' + ( locked ? ' locked' : '' ) + ( cur && cur.id === sp.id ? ' on' : '' ) );
			card.innerHTML = `
				<div class="ws-sp-name" style="color:${ sp.color }">${ esc( sp.name ) }</div>
				<p>${ sp.blurb }</p>
				<ul>${ goals( sp ) }</ul>
				<div class="ws-ev-money"><span>Signing <b>${ money( sp.sign ) }</b></span><span>${ sp.races } races</span><span>${ tv } ${ TARGET_TEXT[ tk ] } → <b>${ money( sp.target.bonus ) }</b></span></div>
				${ zoneText( sp ) }
				<p class="ws-note">${ sponsorClasses( sp ) }${ st.sponsorsDone[ sp.id ] ? ` · ${ st.sponsorsDone[ sp.id ] } contract${ st.sponsorsDone[ sp.id ] > 1 ? 's' : '' } done` : '' }</p>`;
			const act = h( 'div', 'ws-ev-act' );
			if ( locked ) act.append( h( 'span', 'ws-lock', `🔒 Rank: <b style="color:${ rankFor( sp.rep ).color }">${ rankFor( sp.rep ).name }</b> (${ sp.rep } rep)` ) );
			else if ( cur && cur.id === sp.id ) act.append( h( 'span', 'ws-lock', 'Your sponsor' ) );
			else if ( cur ) act.append( this.btn( `Switch · +${ money( sp.sign ) }`, 'chip', () => {

				if ( ! confirm( `Tear up your contract with ${ cur.name } and sign with ${ sp.name }? You keep what ${ cur.name } paid; the rest of their contract is gone.` ) ) return;
				if ( st.switchSponsor( sp.id ) ) {

					this.toast( `Signed with ${ sp.name }: +${ money( sp.sign ) }` );
					this.show( 'sponsors' );

				}

			} ) );
			else act.append( this.btn( `Sign · +${ money( sp.sign ) }`, 'primary', () => {

				if ( st.signSponsor( sp.id ) ) {

					this.toast( `Signed with ${ sp.name }: +${ money( sp.sign ) }` );
					this.show( 'sponsors' );

				}

			} ) );
			card.append( act );
			grid.append( card );

		}

		el.append( grid );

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
		const champ = h( 'div', 'ws-ladder ws-glass' );
		champ.innerHTML = '<div class="ws-card-kicker">Championships</div>' + SERIES.map( ( x ) => {

			const t = st.trophies[ x.id ], p = st.series[ x.id ];
			const now = p && ! p.done ? `round ${ p.round + 1 } of ${ x.rounds.length }` : '';
			return `<div class="ws-kv"><span>${ x.name } · ${ REGION[ x.region ].name }</span><b>${ t ? [ '', '🏆 Champion', '🥈 2nd', '🥉 3rd' ][ t ] : p && p.done ? ordinal( p.final ) : now || '—' }</b></div>`;

		} ).join( '' );
		right.append( champ );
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
		const TABS = [ [ 'rating', 'Rating' ], [ 'rep', 'Reputation' ], [ 'earned', 'Earnings' ], [ 'dist', 'Distance' ], [ 'laps', 'Lap times' ] ];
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
				const LBL = { rating: [ 'Rating', 'By rating' ], rep: [ 'Rep', 'By reputation' ], earned: [ 'Earned', 'By career earnings' ], dist: [ 'Distance', 'By distance on the water' ] }[ by ];
				const val = ( r ) => by === 'earned' ? money( r.earned || 0 ) : by === 'dist' ? `${ ( ( r.dist || 0 ) / ( st.settings.units === 'mph' ? 1609.34 : 1000 ) ).toFixed( 1 ) } ${ st.settings.units === 'mph' ? 'mi' : 'km' }` : by === 'rep' ? r.rep : r.rating;
				const hd = `<div class="ws-lb-row hd"><span>#</span><span class="n">No.</span><span>Racer</span><span>Rank</span><span>${ LBL[ 0 ] }</span><span>Races</span><span>Wins</span></div>`;
				const cols = ( r ) => [ esc( r.rank ), `<b>${ val( r ) }</b>`, r.races, r.wins ];
				panel.innerHTML = `<div class="ws-card-kicker">${ LBL[ 1 ] } · ${ d.total } racer${ d.total === 1 ? '' : 's' }</div>` + ( d.rows.length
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

	// a championship after a round: the points you scored, the standings, and at the end the title
	seriesResult( x, S ) {

		const st = this.state, prog = st.series[ x.id ];
		const rows = S.standings;
		const me = rows.findIndex( ( r ) => r.you );
		const show = rows.slice( 0, 4 );
		if ( me >= 4 ) show.push( rows[ me ] );
		const by = Object.fromEntries( ( prog ? prog.roster : [] ).map( ( r ) => [ r.name, r ] ) );
		const F = S.final;
		const box = h( 'div', 'ws-res-series' );
		box.innerHTML = `
			<div class="ws-res-series-head"><b>${ x.name }</b><span>${ F ? 'Final standings' : `After round ${ S.round } of ${ x.rounds.length }` } · +${ S.gained } pts</span></div>
			${ show.map( ( r ) => `<div class="ws-stand${ r.you ? ' me' : '' }"><span class="p">${ rows.indexOf( r ) + 1 }</span><span class="n">${ r.you ? st.number : by[ r.name ] ? by[ r.name ].number : '' }</span><b>${ esc( r.you ? ( st.name || 'You' ) : r.name ) }</b><span class="pts">${ r.pts }</span></div>` ).join( '' ) }
			${ F ? `<div class="ws-rankup"><span>${ F.pos === 1 ? 'Champion!' : F.pos <= 3 ? 'On the podium' : 'Season over' }</span><b>${ F.pos === 1 ? '🏆 ' : '' }${ ordinal( F.pos ) } in the championship</b><small>${ F.purse ? `+${ money( F.purse ) } · ` : '' }+${ F.rep } rep</small></div>` : '' }`;
		return box;

	}

	// ---------------------------------------------------------------- welcome (a new career)

	screen_welcome( el ) {

		const st = this.state, g = this.game;
		const box = h( 'div', 'ws-welcome ws-glass' );
		box.innerHTML = `
			<div class="ws-card-kicker">New career</div>
			<h2>Who’s racing?</h2>
			<p>Pick your racer name: 2 to 16 letters, numbers, spaces, dots, dashes or apostrophes. It’s painted on your results and goes up on the online leaderboard (rating, reputation, earnings, distance, lap times) as soon as you start. Nothing personal is sent, and you can leave the board in Leaderboard.</p>
			<div class="ws-welcome-form">
				<label>Racer name<input class="ws-w-name" maxlength="16" autocomplete="off" spellcheck="false" placeholder="e.g. Salt Runner"/></label>
				<label>Number<input class="ws-w-num" type="number" min="1" max="99" value="${ st.number }"/></label>
			</div>
			<div class="ws-welcome-msg"></div>`;
		const input = box.querySelector( '.ws-w-name' ), num = box.querySelector( '.ws-w-num' ), msg = box.querySelector( '.ws-welcome-msg' );
		const check = () => {

			const n = cleanName( input.value );
			const bad = input.value.trim() && n !== input.value.trim().replace( /\s+/g, ' ' );
			msg.textContent = ! input.value.trim() ? '' : n.length < 2 ? 'At least 2 letters' : bad ? `Will be saved as “${ n }”` : '';
			go.disabled = n.length < 2;
			return n;

		};

		const go = this.btn( 'Start racing', 'primary big', async () => {

			const n = check();
			if ( n.length < 2 ) return;
			go.disabled = true;
			st.number = Math.max( 1, Math.min( 99, Number( num.value ) | 0 ) || 7 );
			msg.textContent = 'Putting you on the leaderboard…';
			const r = await g.board.register( n );
			if ( r.error ) {

				// the board refused the name: pick another
				msg.textContent = r.error;
				go.disabled = false;
				input.focus();
				return;

			}

			this.toast( r.offline ? `Welcome, ${ st.name }. You’ll appear on the leaderboard once you’re online.` : `Welcome, ${ st.name }: you’re on the leaderboard (#${ r.position } of ${ r.total })` );
			this.show( 'main' );

		} );
		go.disabled = true;
		input.addEventListener( 'input', check );
		for ( const e of [ input, num ] ) e.addEventListener( 'keydown', ( ev ) => {

			ev.stopPropagation();
			if ( ev.key === 'Enter' ) go.click();

		} );
		box.append( go );
		el.append( box );
		setTimeout( () => input.focus(), 50 );

	}

	// ---------------------------------------------------------------- side jobs (deliveries)

	screen_jobs( el ) {

		const st = this.state, g = this.game;
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Side Jobs' ) );
		el.append( head );
		const D = st.deliveries;
		const def = VEHICLES[ st.selected ];
		const slots = def.cargo ?? 1;
		if ( ! DOCK_BY_ID[ this.jobDock ] ) this.jobDock = 'harbour';
		const wrap = h( 'div', 'ws-jobs' );
		const intro = h( 'div', 'ws-jobs-intro ws-glass' );
		intro.innerHTML = `<div class="ws-card-kicker">Deliveries · optional</div>
			<p>Pick up cargo at a dock and run it to another before the clock runs out. Faster pays more (up to +50%); late pays less. Fragile cargo pays for the shape it arrives in: hard landings cost it. In free ride, pull up slowly at any blue beam to see its jobs (keys <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>). None of the career depends on them: they’re extra cash.</p>
			<div class="ws-ev-money"><span>Delivered <b>${ D.done }</b></span><span>Lost <b>${ D.failed }</b></span><span>Earned <b>${ money( D.earned ) }</b></span><span>Best job <b>${ money( D.best ) }</b></span></div>
			<p class="ws-note">Your ${ esc( def.name ) } carries <b>${ slots }</b> cargo slot${ slots === 1 ? '' : 's' }. Boats like the Bluefin 34 CC or the Old Faithful carry the big loads.</p>`;
		wrap.append( intro );
		const body = h( 'div', 'ws-jobs-body' );
		const list = h( 'div', 'ws-strip col' );
		for ( const d of DOCKS ) list.append( this.btn( `<b>${ esc( d.name ) }</b>`, 'chip wide' + ( d.id === this.jobDock ? ' on' : '' ), () => {

			this.jobDock = d.id;
			this._offers = null;
			this.show( 'jobs' );

		} ) );
		body.append( list );
		const card = h( 'div', 'ws-jobs-offers ws-glass' );
		const dock = DOCK_BY_ID[ this.jobDock ];
		if ( ! this._offers || this._offers.from !== dock.id ) this._offers = { from: dock.id, list: makeOffers( dock.id ) };
		card.innerHTML = `<div class="ws-card-kicker">Jobs at ${ esc( dock.name ) }</div>`;
		for ( const o of this._offers.list ) {

			const fits = o.size <= slots;
			const row = h( 'div', 'ws-offer big' + ( fits ? '' : ' no' ), `<div><b>${ esc( o.name ) }</b><span>to ${ esc( DOCK_BY_ID[ o.to ].name ) } · ${ ( o.dist / 1000 ).toFixed( 1 ) } km · ${ fmtTime( o.limit ) } · ${ o.size } slot${ o.size === 1 ? '' : 's' }${ o.fragile ? ' · fragile' : '' }${ o.urgent ? ' · urgent' : '' }</span></div><em>${ money( o.base ) }</em>` );
			row.append( fits ? this.btn( 'Take it', 'chip on', async () => {

				await g.freeRide( null, { dock: dock.id } );
				g.deliveries.accept( o );

			} ) : h( 'span', 'ws-lock', `needs ${ o.size } slots` ) );
			card.append( row );

		}

		const act = h( 'div', 'ws-ev-act' );
		act.append( this.btn( 'New jobs', 'chip', () => {

			this._offers = null;
			this.show( 'jobs' );

		} ), this.btn( `Ride out from ${ esc( dock.name ) }`, 'chip', () => g.freeRide( null, { dock: dock.id } ) ) );
		card.append( act );
		body.append( card );
		wrap.append( body );
		el.append( wrap );

	}

	// ---------------------------------------------------------------- pause

	screen_pause( el ) {

		const g = this.game;
		const box = h( 'div', 'ws-pause ws-glass' );
		box.append( h( 'h2', '', 'Paused' ) );
		box.append( this.btn( 'Resume', 'primary big', () => g.togglePause( false ) ) );
		if ( g.race && g.race.net ) box.append( h( 'p', 'ws-note', 'Online: the race carries on while you’re here.' ) );
		if ( g.race && ! g.race.net ) box.append( this.btn( 'Restart race', 'big', () => {

			g.paused = false;
			g.restartRace();

		} ) );
		if ( g.mode === 'free' ) box.append( this.btn( 'Home menu (Tab)', 'big', () => {

			g.paused = false;
			g.toggleHome( true );

		} ) );
		if ( g.mode === 'free' ) box.append( this.btn( 'Back on the water (R)', 'big', () => {

			g.togglePause( false );
			g.respawn();

		} ) );
		if ( g.deliveries.job ) box.append( this.btn( `Abandon the delivery (${ esc( g.deliveries.job.name ) })`, 'big ghost danger', () => {

			if ( ! confirm( 'Abandon this delivery? It counts as a lost job; there is no penalty beyond that.' ) ) return;
			g.deliveries.abandon();
			this.show( 'pause' );

		} ) );
		if ( g.race && g.race.net ) box.append( this.btn( 'Leave the race (back to the room)', 'big ghost', () => g.netRetire() ) );
		else box.append( this.btn( g.race ? 'Retire to the menu' : 'Back to the menu', 'big ghost', () => g.toMenu() ) );
		box.append( h( 'div', 'ws-help', '<span><kbd>W</kbd><kbd>S</kbd> throttle · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>Shift</kbd> nitrous · <kbd>Q</kbd><kbd>E</kbd> trim · <kbd>C</kbd> camera · <kbd>R</kbd> reset</span>' ) );
		el.append( box );

	}

	// ---------------------------------------------------------------- online racing

	// find or make a room (fn resolves { code, cls }), join it, show its lobby
	async netGo( fn, label ) {

		const g = this.game;
		this.loading( true, label );
		try {

			const r = await fn();
			await g.netJoin( r.code, r.cls );
			this.loading( false );
			this.show( 'netlobby' );

		} catch ( e ) {

			this.loading( false );
			this.toast( e.message );

		}

	}

	screen_online( el ) {

		const st = this.state, g = this.game;
		if ( g.net ) return this.show( 'netlobby' );
		const head = h( 'div', 'ws-head' );
		head.append( this.back(), h( 'h2', '', 'Online Race' ) );
		el.append( head );
		const N = st.net;
		const intro = h( 'div', 'ws-card ws-glass ws-net-intro' );
		intro.innerHTML = `<div class="ws-card-kicker">Race other players · up to 8 a race</div>
			<p>Everyone races a craft of the room's class, with their own upgrades and paint. The host picks the course and starts when everyone's ready. Prize money for beating the others (no reputation or rating: those are the career's). Craft pass through each other online, so nobody gets rammed by lag.</p>
			<div class="ws-ev-money"><span>Racing as <b>${ esc( st.name ) } #${ st.number }</b></span><span>Online races <b>${ N.races }</b></span><span>Wins <b>${ N.wins }</b></span><span>Won <b>${ money( N.earned ) }</b></span></div>`;
		el.append( intro );
		// the class: one you own a craft in
		const owned = Object.keys( CLASSES ).filter( ( c ) => g.netCraftFor( c ) );
		if ( ! owned.includes( this.netClass ) ) this.netClass = VEHICLES[ st.selected ] && owned.includes( VEHICLES[ st.selected ].class ) ? VEHICLES[ st.selected ].class : owned[ 0 ];
		const cls = this.netClass;
		const tabs = h( 'div', 'ws-tabs' );
		for ( const c of owned ) tabs.append( this.btn( `<i style="background:${ CLASSES[ c ].color }"></i>${ CLASSES[ c ].name }`, 'tab' + ( c === cls ? ' on' : '' ), () => {

			this.netClass = c;
			this.show( 'online' );

		} ) );
		el.append( tabs );
		const body = h( 'div', 'ws-net-grid' );
		const go = h( 'div', 'ws-card ws-glass ws-net-go' );
		const craft = VEHICLES[ g.netCraftFor( cls ) ];
		go.innerHTML = `<div class="ws-card-kicker">${ CLASSES[ cls ].name } · in your ${ esc( craft.name ) }</div>`;
		go.append(
			this.btn( '<b>Quick race</b><span>Join an open room of this class, or open one for others to join</span>', 'big primary', () => this.netGo( () => mpQuick( cls ), 'Finding a race…' ) ),
			this.btn( '<b>Private room</b><span>A room only people with its code can join: share the code with friends</span>', 'big', () => this.netGo( () => mpCreate( cls, false ), 'Opening a room…' ) ),
		);
		const join = h( 'div', 'ws-net-join' );
		const inp = h( 'input', 'ws-input ws-code' );
		inp.placeholder = 'CODE';
		inp.maxLength = 5;
		inp.autocomplete = 'off';
		inp.spellcheck = false;
		inp.addEventListener( 'input', () => {

			inp.value = cleanCode( inp.value );

		} );
		const doJoin = () => {

			const code = cleanCode( inp.value );
			if ( code.length !== 5 ) return this.toast( 'A room code has 5 letters and numbers' );
			this.netGo( async () => ( { code, cls: ( await mpInfo( code ) ).room.cls } ), `Joining room ${ code }…` );

		};

		inp.addEventListener( 'keydown', ( e ) => {

			if ( e.key === 'Enter' ) doJoin();

		} );
		join.append( h( 'span', '', 'Got a code?' ), inp, this.btn( 'Join', 'chip', doJoin ) );
		go.append( join );
		body.append( go );
		// the open rooms
		const list = h( 'div', 'ws-card ws-glass ws-net-rooms' );
		list.innerHTML = '<div class="ws-card-kicker">Open rooms</div><p class="ws-note">Looking…</p>';
		body.append( list );
		el.append( body );
		mpRooms().then( ( r ) => {

			if ( this.screen !== 'online' ) return;
			list.innerHTML = '<div class="ws-card-kicker">Open rooms</div>';
			const rooms = r.rooms || [];
			if ( ! rooms.length ) list.append( h( 'p', 'ws-note', 'No open rooms right now. Start a quick race and others can join you.' ) );
			for ( const x of rooms ) {

				const can = !! g.netCraftFor( x.cls );
				const row = h( 'div', 'ws-net-room' + ( can ? '' : ' no' ), `<span class="c">${ x.code }</span><span><i style="background:${ CLASSES[ x.cls ] ? CLASSES[ x.cls ].color : '#888' }"></i>${ CLASSES[ x.cls ] ? CLASSES[ x.cls ].name : x.cls }</span><span>${ x.players } / ${ x.max }</span><span>${ x.state === 'racing' ? 'Racing' : x.track && TRACKS[ x.track ] ? esc( TRACKS[ x.track ].name ) : 'In the lobby' }</span><span class="h">${ x.host ? esc( x.host ) : '' }</span>` );
				row.append( can && x.players < x.max ? this.btn( 'Join', 'chip', () => this.netGo( async () => x, `Joining room ${ x.code }…` ) ) : h( 'em', '', can ? 'Full' : `Needs a ${ CLASSES[ x.cls ] ? CLASSES[ x.cls ].name : '' }` ) );
				list.append( row );

			}

		} ).catch( ( e ) => {

			if ( this.screen === 'online' ) list.innerHTML = `<div class="ws-card-kicker">Open rooms</div><p class="ws-note">${ esc( e.message ) }</p>`;

		} );
		void netApi;

	}

	screen_netlobby( el ) {

		const st = this.state, g = this.game, net = g.net;
		if ( ! net || ! net.room ) return this.show( 'online' );
		const R = net.room, me = net.me() || {}, host = net.isHost;
		const hostP = R.players.find( ( p ) => p.id === R.host );
		// the host's first visit: a course to start from
		if ( host && R.state === 'lobby' && ! R.settings.track && this._netAuto !== R.code ) {

			this._netAuto = R.code;
			net.send( { t: 'set', track: 'bay', laps: TRACKS.bay.laps } );

		}

		const head = h( 'div', 'ws-head' );
		head.append( this.btn( '‹ Leave room', 'back', () => {

			g.netLeave();
			this.show( 'online' );

		} ), h( 'h2', '', `Room ${ R.code }` ) );
		el.append( head );
		const top = h( 'div', 'ws-card ws-glass ws-net-top' );
		const T = R.settings.track && TRACKS[ R.settings.track ];
		const status = R.state === 'racing' ? ( me.racing && ! g.race ? 'You left the race: you’ll be on the grid for the next one when it ends.' : me.racing ? 'The race is starting…' : 'A race is on: you’ll be on the grid for the next one.' )
			: host ? ( R.players.length > 1 ? 'You’re the host: pick the course, then start when everyone’s ready.' : 'You’re the host. Share the code, or start on your own.' )
				: `Waiting for ${ hostP ? esc( hostP.name ) : 'the host' } to start${ me.ready ? '' : ' · say you’re ready' }.`;
		top.innerHTML = `<div class="ws-net-code"><span>Room code</span><b>${ R.code }</b><small>${ R.public ? 'Open: anyone can join from the list' : 'Private: share the code' }</small></div>
			<div class="ws-net-info"><span class="ws-tag" style="background:${ CLASSES[ R.cls ].color }33;color:${ CLASSES[ R.cls ].color }">${ CLASSES[ R.cls ].name }</span>
			<b>${ T ? esc( T.name ) : 'No course yet' }</b><span>${ T ? ( T.loop === false ? 'Sprint, one run' : `${ R.settings.laps || T.laps } lap${ ( R.settings.laps || T.laps ) === 1 ? '' : 's' }${ R.settings.reverse ? ' · reverse' : '' }` ) : '' }</span><p>${ status }</p></div>`;
		const copy = this.btn( 'Copy code', 'chip', () => {

			if ( navigator.clipboard ) navigator.clipboard.writeText( R.code ).then( () => this.toast( `Copied ${ R.code }` ), () => this.toast( R.code ) );

		} );
		top.querySelector( '.ws-net-code' ).append( copy );
		el.append( top );
		const body = h( 'div', 'ws-net-grid' );
		// the racers
		const ppl = h( 'div', 'ws-card ws-glass ws-net-players' );
		ppl.innerHTML = `<div class="ws-card-kicker">Racers · ${ R.players.length } / ${ R.max }</div>` + R.players.map( ( p ) => {

			const v = VEHICLES[ p.craft ];
			const tag = p.id === R.host ? '<em class="host">HOST</em>' : R.state === 'racing' ? ( p.racing ? '<em>RACING</em>' : '<em class="wait">NEXT RACE</em>' ) : p.ready ? '<em class="ok">READY</em>' : '<em class="wait">NOT READY</em>';
			return `<div class="ws-net-p${ p.id === net.you ? ' me' : '' }"><span class="n" style="background:${ hex( p.livery ? p.livery.b : 0x1060d0 ) }">${ p.number }</span><b>${ esc( p.name ) }${ p.id === net.you ? ' (you)' : '' }</b><span>${ v ? esc( v.name ) : '' }</span>${ tag }</div>`;

		} ).join( '' );
		body.append( ppl );
		// you: your craft, ready; the host: the course and the start
		const side = h( 'div', 'ws-card ws-glass ws-net-side' );
		side.append( h( 'div', 'ws-card-kicker', 'Your craft' ) );
		const crafts = h( 'div', 'ws-strip' );
		for ( const id of VEHICLE_ORDER.filter( ( v ) => VEHICLES[ v ].class === R.cls && st.owns( v ) ) ) crafts.append( this.btn( `<b>${ VEHICLES[ id ].name }</b>`, 'chip wide' + ( id === st.selected ? ' on' : '' ), () => {

			if ( R.state === 'racing' && me.racing ) return;
			g.netSetCraft( id );

		} ) );
		side.append( crafts );
		if ( host && R.state === 'lobby' ) {

			side.append( h( 'div', 'ws-card-kicker', 'Course' ) );
			const sel = h( 'select', 'ws-select' );
			for ( const [ id, t ] of Object.entries( TRACKS ) ) {

				const o = h( 'option', '', `${ t.name }${ t.loop === false ? ' (sprint)' : '' }` );
				o.value = id;
				if ( id === R.settings.track ) o.selected = true;
				sel.append( o );

			}

			sel.addEventListener( 'change', () => net.send( { t: 'set', track: sel.value, laps: TRACKS[ sel.value ].laps, reverse: false } ) );
			side.append( sel );
			if ( T && T.loop !== false ) {

				const laps = R.settings.laps || T.laps;
				const row = h( 'div', 'ws-net-laps' );
				row.append(
					this.btn( '−', 'chip', () => laps > 1 && net.send( { t: 'set', laps: laps - 1 } ) ),
					h( 'span', '', `<b>${ laps }</b> lap${ laps === 1 ? '' : 's' }` ),
					this.btn( '+', 'chip', () => laps < 10 && net.send( { t: 'set', laps: laps + 1 } ) ),
					this.btn( R.settings.reverse ? 'Reverse ✓' : 'Reverse', 'chip' + ( R.settings.reverse ? ' on' : '' ), () => net.send( { t: 'set', reverse: ! R.settings.reverse } ) ),
				);
				side.append( row );

			}

			side.append( this.btn( R.public ? 'Open room · make private' : 'Private room · open to all', 'chip', () => net.send( { t: 'set', public: ! R.public } ) ) );
			const waiting = R.players.filter( ( p ) => p.id !== net.you && ! p.ready );
			side.append( this.btn( waiting.length ? `Start · waiting for ${ waiting.length }` : 'Start the race', 'big primary' + ( waiting.length ? ' poor' : '' ), () => net.send( { t: 'start' } ) ) );

		} else if ( R.state === 'lobby' ) side.append( this.btn( me.ready ? 'Ready ✓ (tap to wait)' : 'I’m ready', 'big ' + ( me.ready ? '' : 'primary' ), () => net.send( { t: 'ready', on: ! me.ready } ) ) );
		const lens = this._trackLen || ( this._trackLen = {} );
		if ( T && ! lens[ R.settings.track ] ) lens[ R.settings.track ] = new CoursePath( T, g.app.terrainData ).length;
		const T2 = T ? lens[ R.settings.track ] : 0;
		if ( T ) side.append( h( 'p', 'ws-note', `${ esc( T.blurb || '' ) } ${ ( T2 / 1000 ).toFixed( 1 ) } km a lap. Win here: up to ${ money( netPrize( R.cls, 1, Math.max( 2, R.players.length ) ) ) } with ${ Math.max( 2, R.players.length ) } racing.` ) );
		body.append( side );
		el.append( body );

	}

	screen_netresults( el, R ) {

		const g = this.game;
		const box = h( 'div', 'ws-results ws-glass' );
		box.append( h( 'div', 'ws-res-kicker', `Online race · ${ esc( R.track ) }${ R.field > 1 ? ` · ${ R.field } racers` : '' }` ) );
		box.append( h( 'h2', 'ws-res-title', R.dnf ? 'Did not finish' : R.field < 2 ? 'Finished' : R.place === 1 ? 'You win!' : `${ ordinal( R.place ) } place` ) );
		if ( R.lost ) box.append( h( 'p', 'ws-note', 'Lost the connection to the room: this is the order as it stood here, and no prize.' ) );
		const lead = R.order.find( ( o ) => ! o.dnf );
		const table = h( 'div', 'ws-res-table' );
		R.order.forEach( ( r, i ) => {

			const t = r.time !== null && r.time !== undefined ? r.time + ( r.penalty || 0 ) : null;
			const gap = r.dnf ? ( r.gone ? 'Left' : 'DNF' ) : r === lead ? fmt( t ) : `+${ ( t - lead.time - ( lead.penalty || 0 ) ).toFixed( 2 ) }`;
			const v = VEHICLES[ r.craft ];
			table.append( h( 'div', 'ws-res-row' + ( r.isPlayer ? ' me' : '' ), `<span class="p">${ i + 1 }</span><span class="n">${ r.number }</span><span class="nm">${ esc( r.name ) }</span><span class="v">${ v ? v.name : '' }</span><span class="t">${ gap }${ r.penalty ? ` <small>+${ r.penalty }s</small>` : '' }</span>` ) );

		} );
		box.append( table );
		const sum = h( 'div', 'ws-res-sum' );
		sum.innerHTML = `<span>Prize <b>${ money( R.prize ) }</b></span><span>Best lap <b>${ fmt( R.bestLap ) }</b></span><span>Online wins <b>${ this.state.net.wins }</b></span>`;
		box.append( sum );
		const act = h( 'div', 'ws-res-act' );
		if ( g.net ) act.append( this.btn( 'Back to the room', 'primary', () => g.netBackToRoom() ) );
		act.append( this.btn( g.net ? 'Leave the room' : 'Continue', g.net ? 'ghost' : 'primary', () => {

			g.netLeave();
			g.toMenu();
			this.show( 'online' );

		} ) );
		box.append( act );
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
			${ R.pits !== null && R.pits !== undefined ? `<span>Pit stops <b>${ R.pits }</b></span>` : '' }
			<span>Best lap <b>${ fmt( R.bestLap ) }</b>${ R.lapRecord ? ' <em>RECORD!</em>' : R.prevRecord ? ` <small>record ${ fmt( R.prevRecord ) }</small>` : '' }</span>
			${ R.missed ? `<span>Missed gates <b>${ R.missed } (+${ R.penalty }s)</b></span>` : '' }
			<span>Reputation <b>+${ R.repGain || 0 }</b>${ R.firstWin ? ' <em>FIRST WIN!</em>' : '' }</span>
			${ trial ? '' : `<span>Rating <b>${ this.state.rating }</b> <small class="${ ( R.ratingDelta || 0 ) >= 0 ? 'up' : 'down' }">${ ( R.ratingDelta || 0 ) >= 0 ? '+' : '' }${ R.ratingDelta || 0 }</small></span>` }`;
		box.append( sum );
		if ( R.series && ev ) box.append( this.seriesResult( SERIES_BY_ID[ ev.series ], R.series ) );
		if ( R.sponsor ) {

			const S = R.sponsor;
			box.append( h( 'div', 'ws-res-sponsor', `<span style="color:${ S.color }">${ esc( S.name ) }</span>${ S.lines.length ? S.lines.map( ( [ k, v ] ) => `<span>${ GOAL_TEXT[ k ] } <b>+${ money( v ) }</b></span>` ).join( '' ) : '<span>No bonus this time</span>' }${ S.bonus ? `<span class="hit">Target hit! <b>+${ money( S.bonus ) }</b></span>` : '' }<small>${ S.ended ? `Contract complete · ${ money( S.earned ) } in all` : `${ S.left } race${ S.left === 1 ? '' : 's' } left on the contract` }</small>` ) );

		}

		if ( R.rankUp ) box.append( h( 'div', 'ws-rankup', `<span>Rank up!</span><b style="color:${ R.rankUp.color }">${ R.rankUp.name }</b><small>New events are open in the career.</small>` ) );
		const saved = h( 'div', 'ws-res-saved', '✓ Career saved<span class="ws-res-board"></span>' );
		box.append( saved );
		this.boardUpdate( R, saved );
		const act = h( 'div', 'ws-res-act' );
		const quick = race && race.quick;
		act.append( this.btn( 'Continue', 'primary', () => {

			g.toMenu();
			if ( ev && ! quick ) {

				if ( ev.series ) this.show( 'series', ev.series );
				else {

					this.region = ev.region;
					this.show( 'events' );

				}

			}

		} ) );
		if ( ev && ev.series && R.series && ! R.series.final ) {

			const x = SERIES_BY_ID[ ev.series ];
			act.append( this.btn( `Next: round ${ R.series.round + 1 }`, 'ghost', () => this.race( x.events[ R.series.round ] ) ) );

		} else if ( ev && ! ev.series ) act.append( this.btn( 'Race again', 'ghost', () => this.race( ev ) ) );
		box.append( act );
		el.append( box );

	}

}
