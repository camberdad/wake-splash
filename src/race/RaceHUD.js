import { VEHICLES, CLASSES, MPH } from './Vehicles.js';
import { craftStats } from './Upgrades.js';
import { fmt, ordinal } from './RaceGame.js';
import { DOCK_BY_ID, fmtTime, jobPay } from './Deliveries.js';
import './race.css';

// The race HUD (DOM over the canvas):
//   top left      position, lap, race time, last / best lap; the standings under it
//   top centre    the next gate: an arrow toward it and the distance; big messages (lights, laps, warnings)
//   bottom right  the speedometer (needle + digits), the tach, trim and nitrous
//   bottom left   the course map, turning with you
// In free ride only the gauges show.

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};

const UNITS = {
	mph: { k: 1 / MPH, label: 'MPH' },
	kmh: { k: 3.6, label: 'KM/H' },
	kn: { k: 1 / 0.514444, label: 'KNOTS' },
};

export class RaceHUD {

	constructor( game ) {

		this.game = game;
		const root = this.root = h( 'div', 'ws-hud' );
		document.body.append( root );

		// ---- position / laps / times
		this.posEl = h( 'div', 'ws-pos ws-glass', `
			<div class="ws-pos-main"><span class="ws-pos-n">-</span><span class="ws-pos-of">/-</span></div>
			<div class="ws-pos-rows">
				<div><span class="ws-k">LAP</span><b class="ws-lap">1/3</b></div>
				<div><span class="ws-k">TIME</span><b class="ws-time">0:00.00</b></div>
				<div><span class="ws-k">LAST</span><b class="ws-last">--:--.--</b></div>
				<div><span class="ws-k">BEST</span><b class="ws-best">--:--.--</b></div>
				<div class="ws-pen" hidden><span class="ws-k">PEN</span><b class="ws-penv">+0s</b></div>
				<div class="ws-tt" hidden><span class="ws-k">GOLD</span><b class="ws-ttv">--</b></div>
			</div>` );
		// ---- endurance: fuel, the engine's condition, when to pit
		this.fuelEl = h( 'div', 'ws-fuel ws-glass', `
			<div class="ws-fuel-row"><span class="ws-k">FUEL</span><div class="ws-fuel-bar"><i></i><em></em></div><b class="ws-fuel-l">--</b></div>
			<div class="ws-fuel-row"><span class="ws-k">ENGINE</span><div class="ws-fuel-bar eng"><i></i></div><b class="ws-fuel-c">100%</b></div>
			<div class="ws-fuel-msg"></div>` );
		this.fuelEl.hidden = true;
		this.board = h( 'div', 'ws-board' );
		// ---- the next gate
		this.gateEl = h( 'div', 'ws-gate', `<svg viewBox="-20 -20 40 40" class="ws-arrow"><path d="M0,-16 L11,8 L0,3 L-11,8 Z"/></svg><div class="ws-gate-txt"><b class="ws-gate-d">0</b><span class="ws-gate-n">GATE 1/1</span></div>` );
		// ---- messages
		this.flashEl = h( 'div', 'ws-flash' );
		this.warnEl = h( 'div', 'ws-warn' );
		// ---- gauges
		this.gauge = h( 'div', 'ws-gauge', this._gaugeSVG() );
		// ---- map
		this.mapEl = h( 'canvas', 'ws-map ws-glass' );
		this.mapEl.width = 220; this.mapEl.height = 220;
		// ---- hints
		this.keysEl = h( 'div', 'ws-keys ws-glass', `<span><kbd>W</kbd><kbd>S</kbd> throttle / brake</span><span><kbd>A</kbd><kbd>D</kbd> steer</span><span><kbd>Shift</kbd> nitrous</span><span><kbd>Q</kbd><kbd>E</kbd> trim</span><span><kbd>C</kbd> camera</span><span><kbd>B</kbd> look back</span><span><kbd>R</kbd> reset</span><span><kbd>Esc</kbd> pause</span>` );
		// ---- the right-hand side: your sponsor's badge and zone, the delivery job (free ride)
		this.sideEl = h( 'div', 'ws-side' );
		this.spEl = h( 'div', 'ws-spon ws-glass' );
		this.jobEl = h( 'div', 'ws-job ws-glass' );
		this.spEl.hidden = this.jobEl.hidden = true;
		this.sideEl.append( this.spEl, this.jobEl );
		this.jobEl.addEventListener( 'click', ( e ) => {

			const row = e.target.closest( '[data-offer]' );
			if ( row ) game.deliveries.accept( Number( row.dataset.offer ) );

		} );
		root.append( this.posEl, this.fuelEl, this.board, this.gateEl, this.flashEl, this.warnEl, this.gauge, this.mapEl, this.keysEl, this.sideEl );
		this.needle = this.gauge.querySelector( '.ws-needle' );
		this.spdEl = this.gauge.querySelector( '.ws-spd' );
		this.unitEl = this.gauge.querySelector( '.ws-unit' );
		this.tach = this.gauge.querySelector( '.ws-tach' );
		this.trimEl = this.gauge.querySelector( '.ws-trim' );
		this.nitroEl = this.gauge.querySelector( '.ws-nitro i' );
		this.nameEl = this.gauge.querySelector( '.ws-craft' );
		this.ticks = this.gauge.querySelector( '.ws-ticks' );
		this._mapCache = null;
		this._warnT = 0;
		this._keysT = 0;
		this.setMode( game.mode );

	}

	_gaugeSVG() {

		return `
		<svg viewBox="0 0 220 220" class="ws-gauge-svg">
			<defs>
				<linearGradient id="wsArc" x1="0" x2="1"><stop offset="0" stop-color="#3de0ff"/><stop offset="0.7" stop-color="#7affc9"/><stop offset="1" stop-color="#ff5a2b"/></linearGradient>
			</defs>
			<circle cx="110" cy="110" r="100" class="ws-g-bg"/>
			<path class="ws-g-track" d="${ this._arc( 110, 110, 86, - 225, 45 ) }"/>
			<path class="ws-tach" d="${ this._arc( 110, 110, 86, - 225, 45 ) }" pathLength="100"/>
			<g class="ws-ticks"></g>
			<line class="ws-needle" x1="110" y1="110" x2="110" y2="34"/>
			<circle cx="110" cy="110" r="7" class="ws-hub"/>
		</svg>
		<div class="ws-spd-box"><b class="ws-spd">0</b><span class="ws-unit">MPH</span></div>
		<div class="ws-craft">CRAFT</div>
		<div class="ws-under">
			<div class="ws-trim" title="Trim (Q / E)"><span></span><span></span><span></span><span></span><span></span></div>
			<div class="ws-nitro" title="Nitrous (Shift)"><i></i><em>N₂O</em></div>
		</div>`;

	}

	_arc( cx, cy, r, a0, a1 ) {

		const p = ( a ) => [ cx + r * Math.cos( a * Math.PI / 180 ), cy + r * Math.sin( a * Math.PI / 180 ) ];
		const [ x0, y0 ] = p( a0 ), [ x1, y1 ] = p( a1 );
		return `M${ x0.toFixed( 1 ) },${ y0.toFixed( 1 ) } A${ r },${ r } 0 ${ a1 - a0 > 180 ? 1 : 0 } 1 ${ x1.toFixed( 1 ) },${ y1.toFixed( 1 ) }`;

	}

	// the dial's scale for the craft in use (its top speed with upgrades, rounded up)
	_scale( id ) {

		const units = UNITS[ this.game.state.settings.units ] || UNITS.mph;
		const g = this.game.state.craft( id );
		const top = craftStats( id, g ? g.upgrades : undefined ).topMph * MPH * units.k * 1.15;
		const step = top > 150 ? 20 : top > 70 ? 10 : 5;
		const max = Math.ceil( top / ( step * 2 ) ) * step * 2;
		if ( this._scaleKey === id + units.label + max ) return;
		this._scaleKey = id + units.label + max;
		this.max = max;
		this.unitEl.textContent = units.label;
		let svg = '';
		for ( let v = 0; v <= max; v += step ) {

			const a = ( - 225 + 270 * v / max ) * Math.PI / 180;
			const major = ( v / step ) % 2 === 0;
			const r0 = major ? 72 : 76, r1 = 82;
			svg += `<line x1="${ ( 110 + Math.cos( a ) * r0 ).toFixed( 1 ) }" y1="${ ( 110 + Math.sin( a ) * r0 ).toFixed( 1 ) }" x2="${ ( 110 + Math.cos( a ) * r1 ).toFixed( 1 ) }" y2="${ ( 110 + Math.sin( a ) * r1 ).toFixed( 1 ) }" class="${ major ? 'maj' : 'min' }"/>`;
			if ( major ) svg += `<text x="${ ( 110 + Math.cos( a ) * 60 ).toFixed( 1 ) }" y="${ ( 110 + Math.sin( a ) * 60 + 4 ).toFixed( 1 ) }">${ v }</text>`;

		}

		this.ticks.innerHTML = svg;
		const def = VEHICLES[ id ];
		this.nameEl.innerHTML = `<i style="background:${ CLASSES[ def.class ].color }"></i>${ def.name }`;

	}

	// an arrow toward world point (x, z) relative to the camera's heading
	_arrow( x, z ) {

		const g = this.game, b = g.app.boatCtl, cam = g.app.camera;
		cam.getWorldDirection( this._dir2 || ( this._dir2 = cam.position.clone() ) );
		const rel = Math.atan2( x - b.position.x, z - b.position.z ) - Math.atan2( this._dir2.x, this._dir2.z );
		return `<svg viewBox="-20 -20 40 40" class="ws-arrow" style="transform:rotate(${ ( - rel * 180 / Math.PI ).toFixed( 0 ) }deg)"><path d="M0,-16 L11,8 L0,3 L-11,8 Z"/></svg>`;

	}

	_dist( m ) {

		return this.game.state.settings.units === 'mph' ? `${ ( m / 1609.34 ).toFixed( m < 1609 ? 2 : 1 ) } mi` : `${ ( m / 1000 ).toFixed( m < 1000 ? 2 : 1 ) } km`;

	}

	_side() {

		const g = this.game;
		const money = ( v ) => '$' + Math.round( v ).toLocaleString( 'en-US' );
		// the sponsor
		const sp = g.mode !== 'menu' && g.sponsorRide.info;
		this.spEl.hidden = ! sp;
		if ( sp ) {

			const z = sp.zone;
			let line;
			if ( ! sp.covered ) line = `<span class="dim">They don’t back this craft</span>`;
			else if ( sp.inside ) line = `<span class="in">● In ${ z.name }</span> ${ money( sp.perKm ) }/km${ sp.mph < sp.minMph ? ' · get moving' : '' }`;
			else line = `${ this._arrow( z.x, z.z ) }<span>${ z.name } · ${ this._dist( Math.max( 0, sp.dist - z.r ) ) }</span>`;
			this.spEl.style.setProperty( '--c', sp.color );
			this.spEl.innerHTML = `<div class="ws-spon-name"><i></i>${ sp.name }</div><div class="ws-spon-line">${ line }</div>
				<div class="ws-spon-sub">${ sp.km.toFixed( 1 ) } km · ${ money( sp.earned ) } earned${ sp.next ? ` · next: ${ sp.next[ 0 ] } mph +${ money( sp.next[ 1 ] ) }` : '' }</div>`;

		}

		// the delivery
		const d = g.deliveries.hud();
		this.jobEl.hidden = ! d;
		if ( ! d ) return;
		if ( d.kind === 'job' ) {

			const j = d.job;
			const est = jobPay( j, j.t, j.cond );
			const late = d.left < 0;
			this.jobEl.className = 'ws-job ws-glass job';
			this.jobEl.innerHTML = `<div class="ws-card-kicker">Delivery · ${ j.name }${ j.fragile ? ' · <b class="frag">FRAGILE</b>' : '' }${ j.urgent ? ' · urgent' : '' }</div>
				<div class="ws-job-to">${ this._arrow( d.to.x, d.to.z ) }<div><b>${ d.to.name }</b><span>${ this._dist( d.dist ) }</span></div></div>
				<div class="ws-job-row"><span class="${ late ? 'late' : '' }">${ late ? 'LATE ' + fmtTime( - d.left ) : fmtTime( d.left ) + ' left' }</span><span>${ money( est.pay ) } now</span></div>
				${ j.fragile ? `<div class="ws-job-cond"><i style="width:${ ( j.cond * 100 ).toFixed( 0 ) }%"></i></div>` : '' }
				<div class="ws-job-hint">Pull up slowly at the green beam · Esc to abandon</div>`;

		} else if ( d.kind === 'offers' ) {

			this.jobEl.className = 'ws-job ws-glass offers';
			this.jobEl.innerHTML = `<div class="ws-card-kicker">${ d.dock.name } · jobs · ${ d.slots } cargo slot${ d.slots === 1 ? '' : 's' }</div>` + d.offers.map( ( o, i ) => {

				const fits = o.size <= d.slots;
				return `<div class="ws-offer${ fits ? '' : ' no' }" data-offer="${ i }"><kbd>${ i + 1 }</kbd><div><b>${ o.name }</b><span>to ${ DOCK_BY_ID[ o.to ].name } · ${ this._dist( o.dist ) } · ${ fmtTime( o.limit ) }${ o.fragile ? ' · fragile' : '' }${ fits ? '' : ` · needs ${ o.size } slots` }</span></div><em>${ money( o.base ) }</em></div>`;

			} ).join( '' ) + `<div class="ws-job-hint">Optional side jobs: they pay, nothing in the career needs them</div>`;

		} else if ( d.kind === 'dock' ) {

			this.jobEl.className = 'ws-job ws-glass mini';
			this.jobEl.innerHTML = `<div class="ws-card-kicker">${ d.dock.name }</div><div class="ws-job-hint">Slow down to see the jobs here</div>`;

		} else {

			this.jobEl.className = 'ws-job ws-glass mini';
			this.jobEl.innerHTML = `<div class="ws-job-to">${ this._arrow( d.dock.x, d.dock.z ) }<div><b>${ d.dock.name }</b><span>${ this._dist( d.dist ) } · delivery jobs (blue beams)</span></div></div>`;

		}

	}

	setMode( mode ) {

		this.mode = mode;
		this.root.dataset.mode = mode;
		if ( mode === 'free' ) this._keysT = 7;

	}

	startRace( race ) {

		this.race = race;
		this._mapCache = null;
		this.setMode( 'race' );
		this._keysT = 9;
		this.board.innerHTML = '';
		this._rows = new Map();
		this._lay = null;

	}

	endRace() {

		this.race = null;
		this.flashEl.innerHTML = '';
		this.warnEl.className = 'ws-warn';

	}

	flash( text, ms = 1200, kind = 'lap', sub = '' ) {

		const el = h( 'div', `ws-flash-item ws-${ kind }`, `<b>${ text }</b>${ sub ? `<span>${ sub }</span>` : '' }` );
		this.flashEl.innerHTML = '';
		this.flashEl.append( el );
		clearTimeout( this._flashT );
		this._flashT = setTimeout( () => el.classList.add( 'out' ), ms );

	}

	warn( text, sub ) {

		this._warnT = 0.4;
		this.warnEl.innerHTML = `<b>${ text }</b><span>${ sub || '' }</span>`;

	}

	update( dt ) {

		const g = this.game, b = g.app.boatCtl;
		const show = g.mode !== 'menu' && ! ( g.menu && g.menu.visible && g.menu.screen !== 'pause' );
		this.root.classList.toggle( 'hidden', ! show );
		this.root.classList.toggle( 'paused', g.paused );
		if ( ! show ) return;
		// ---- gauges
		const id = g._craftId;
		if ( id ) this._scale( id );
		const units = UNITS[ g.state.settings.units ] || UNITS.mph;
		const spd = Math.max( 0, b.forwardSpeed ) * units.k;
		const a = - 225 + 270 * Math.min( 1.04, spd / ( this.max || 100 ) );
		this.needle.setAttribute( 'transform', `rotate(${ ( a + 90 ).toFixed( 1 ) } 110 110)` );
		this.spdEl.textContent = Math.round( spd );
		this.tach.style.strokeDasharray = `${ Math.min( 100, b.rpm * 92 ).toFixed( 1 ) } 100`;
		this.tach.classList.toggle( 'red', b.rpm > 0.97 );
		const tl = Math.round( g.trimLevel ) + 2;
		this.trimEl.querySelectorAll( 'span' ).forEach( ( s, i ) => s.classList.toggle( 'on', i === tl ) );
		const st = id ? craftStats( id, ( g.state.craft( id ) || {} ).upgrades ) : null;
		const bottle = st ? st.bottle : 0;
		this.nitroEl.parentElement.classList.toggle( 'none', ! bottle );
		this.nitroEl.style.width = bottle ? `${ ( 100 * g.nitro / bottle ).toFixed( 1 ) }%` : '0%';
		this.nitroEl.parentElement.classList.toggle( 'firing', b.boost > 0 );
		// ---- hints fade
		this._keysT -= dt;
		this.keysEl.classList.toggle( 'out', this._keysT <= 0 );
		// ---- warnings
		this._warnT -= dt;
		this.warnEl.className = 'ws-warn' + ( this._warnT > 0 ? ' on' : '' );
		this._sideT = ( this._sideT || 0 ) - dt;
		if ( this._sideT <= 0 ) {

			this._sideT = 0.15;
			this._side();

		}

		const race = g.race;
		if ( ! race ) return;
		const p = g.player, path = race.path;
		// position, laps, times
		const n = race.order ? race.order.length : race.racers.length;
		const trial = race.format === 'timetrial';
		this.posEl.querySelector( '.ws-pos-n' ).textContent = trial ? '⏱' : p.place || '-';
		this.posEl.querySelector( '.ws-pos-of' ).textContent = trial ? '' : `/${ n }`;
		const tt = this.posEl.querySelector( '.ws-tt' );
		tt.hidden = ! trial;
		if ( trial && race.targets ) {

			// against gold: the time so far less gold's time to this point of the course
			const total = race.laps * path.length;
			const frac = Math.max( 0, Math.min( 1, p.progress / total ) );
			const d = ( p.finished ? p.finishTime + p.penalty : race.time + p.penalty ) - race.targets.gold * frac;
			const v = tt.querySelector( '.ws-ttv' );
			v.textContent = race.phase === 'go' || p.finished ? `${ d >= 0 ? '+' : '−' }${ Math.abs( d ).toFixed( 1 ) }s` : fmt( race.targets.gold );
			v.style.color = d <= 0 ? '#7affc9' : d < race.targets.gold * 0.07 ? '#ffd23f' : '#ff7a5a';

		}
		this.posEl.querySelector( '.ws-lap' ).textContent = path.loop ? `${ Math.min( race.laps, p.gateLap + 1 ) }/${ race.laps }` : 'SPRINT';
		this.posEl.querySelector( '.ws-time' ).textContent = fmt( p.finished ? p.finishTime : race.time );
		const L = p.lapTimes;
		this.posEl.querySelector( '.ws-last' ).textContent = L.length ? fmt( L[ L.length - 1 ] ) : '--:--.--';
		this.posEl.querySelector( '.ws-best' ).textContent = L.length ? fmt( Math.min( ...L ) ) : '--:--.--';
		const pen = this.posEl.querySelector( '.ws-pen' );
		pen.hidden = ! p.penalty;
		pen.querySelector( '.ws-penv' ).textContent = `+${ p.penalty }s`;
		// the standings sit under the timing panel, which grows a row for a penalty or a
		// gold split; a time trial has no standings (it is you alone)
		const lay = `${ trial }${ pen.hidden }${ !! race.endurance }`;
		if ( lay !== this._lay ) {

			this._lay = lay;
			this.board.hidden = trial;
			this.fuelEl.hidden = ! race.endurance;
			const below = this.posEl.offsetTop + this.posEl.offsetHeight + 12;
			this.fuelEl.style.top = `${ below }px`;
			this.board.style.top = `${ Math.max( 200, below + ( race.endurance ? this.fuelEl.offsetHeight + 10 : 0 ) ) }px`;

		}
		// standings (gaps from the leader by progress / pace)
		if ( race.order ) this._standings( race );
		this._fuel( race );
		// the next gate: the arrow points at it relative to the camera's heading
		const G = path.gates;
		const gate = G[ p.nextGate % G.length ];
		const cam = g.app.camera;
		const dx = gate.x - b.position.x, dz = gate.z - b.position.z;
		cam.getWorldDirection( this._dir || ( this._dir = cam.position.clone() ) );
		const camYaw = Math.atan2( this._dir.x, this._dir.z );
		const rel = Math.atan2( dx, dz ) - camYaw;
		const deg = - rel * 180 / Math.PI;
		this.gateEl.querySelector( '.ws-arrow' ).style.transform = `rotate(${ deg.toFixed( 1 ) }deg)`;
		const units2 = g.state.settings.units === 'mph' ? [ 3.28084, 'ft' ] : [ 1, 'm' ];
		this.gateEl.querySelector( '.ws-gate-d' ).textContent = `${ Math.round( Math.hypot( dx, dz ) * units2[ 0 ] ) }${ units2[ 1 ] }`;
		const gi = p.nextGate % G.length;
		this.gateEl.querySelector( '.ws-gate-n' ).textContent = gi === 0 ? ( p.gateLap >= race.laps - 1 ? 'FINISH' : 'LAP LINE' ) : `GATE ${ gi }/${ G.length - 1 }`;
		this.gateEl.classList.toggle( 'hidden', p.finished || race.phase === 'intro' );
		this._map( race );

	}

	// the fuel gauge: what's left (in laps at full throttle), the engine, and the call from the pit wall
	_fuel( race ) {

		const E = race.endurance, p = this.game.player;
		if ( ! E || p.fuel === null ) return;
		const f = p.fuel / E.tank;
		const bar = this.fuelEl.querySelector( '.ws-fuel-bar i' );
		bar.style.width = `${ ( f * 100 ).toFixed( 1 ) }%`;
		bar.className = f < 0.15 ? 'low' : f < 0.3 ? 'mid' : '';
		// the mark: the fuel it takes to the end of the race, if it's in this tank
		const left = Math.max( 0, race.laps * E.L - p.progress );
		const mark = this.fuelEl.querySelector( '.ws-fuel-bar em' );
		mark.style.left = `${ Math.min( 100, left / E.tank * 100 ).toFixed( 1 ) }%`;
		mark.hidden = left > E.tank;
		this.fuelEl.querySelector( '.ws-fuel-l' ).textContent = `${ ( p.fuel / E.L ).toFixed( 1 ) } lap${ Math.abs( p.fuel / E.L - 1 ) < 0.05 ? '' : 's' }`;
		const eng = this.fuelEl.querySelector( '.eng i' );
		eng.style.width = `${ ( p.cond * 100 ).toFixed( 1 ) }%`;
		eng.className = p.cond < 0.5 ? 'low' : p.cond < 0.75 ? 'mid' : '';
		this.fuelEl.querySelector( '.ws-fuel-c' ).textContent = `${ Math.round( p.cond * 100 ) }%`;
		// the call: in the pit, out of fuel, box this lap, or how far you can go
		const dPit = ( ( ( E.pit.s - p.s ) % E.L ) + E.L ) % E.L;
		let msg = '', cls = '';
		if ( p.finished ) msg = p.pits ? `${ p.pits } stop${ p.pits > 1 ? 's' : '' }` : 'No stops';
		else if ( p.inPit ) {

			msg = p.fuel >= E.tank && p.cond >= 1 ? 'FULL · GO!' : `FILLING ${ Math.round( f * 100 ) }%`;
			cls = 'go';

		} else if ( p.fuel <= 0 ) {

			msg = 'OUT OF FUEL · PIT!';
			cls = 'hot';

		} else if ( left > p.fuel && p.fuel < dPit + E.L ) {

			msg = `BOX THIS LAP · pit ${ Math.round( dPit ) } m`;
			cls = 'hot';

		} else if ( left > p.fuel ) msg = `Pit ahead in ${ Math.round( dPit ) } m (${ E.pit.side > 0 ? 'left' : 'right' })`;
		else msg = 'Enough to the flag';
		const m = this.fuelEl.querySelector( '.ws-fuel-msg' );
		m.textContent = msg;
		m.className = 'ws-fuel-msg ' + cls;

	}

	_standings( race ) {

		const order = race.order;
		const lead = order[ 0 ];
		const rows = this._rows;
		order.forEach( ( r, i ) => {

			let el = rows.get( r );
			if ( ! el ) {

				el = h( 'div', 'ws-row' + ( r.isPlayer ? ' me' : '' ), `<span class="ws-rp"></span><span class="ws-rn"></span><span class="ws-rname"></span><span class="ws-rgap"></span>` );
				rows.set( r, el );
				this.board.append( el );

			}

			el.style.transform = `translateY(${ i * 26 }px)`;
			el.classList.toggle( 'out', !! r.eliminated );
			el.querySelector( '.ws-rp' ).textContent = i + 1;
			el.querySelector( '.ws-rn' ).textContent = r.number;
			el.querySelector( '.ws-rname' ).textContent = r.isPlayer ? ( r.name || 'You' ) : r.name;
			let gap = '';
			if ( r.eliminated ) gap = 'OUT';
			else if ( ( r.pitT > 0 || r.inPit ) && ! r.finished ) gap = 'PIT';
			else if ( i > 0 ) {

				if ( r.finished && lead.finished ) gap = `+${ ( r.finishTime + ( r.penalty || 0 ) - lead.finishTime - ( lead.penalty || 0 ) ).toFixed( 1 ) }`;
				else {

					const v = Math.max( 8, r.isPlayer ? this.game.app.boatCtl.speed : r.u || 10 );
					gap = `+${ Math.max( 0, ( lead.progress - r.progress ) / v ).toFixed( 1 ) }`;

				}

			} else gap = r.finished ? 'FIN' : 'LEAD';
			el.querySelector( '.ws-rgap' ).textContent = gap;

		} );
		this.board.style.height = `${ order.length * 26 }px`;

	}

	// the stretch of course from the player to the distance sEnd (along the line), drawn bright with
	// arrowheads every so often and at its end
	_route( ctx, path, p, sEnd, scale ) {

		const L = path.length, S = path.s, n = path.n;
		let s0 = path.loop ? ( ( p.progress % L ) + L ) % L : Math.max( 0, Math.min( L, p.progress ) );
		let s1 = sEnd;
		if ( path.loop && s1 <= s0 + 1 ) s1 += L;
		if ( s1 <= s0 ) return;
		// the first sample past s0 (binary search)
		let lo = 0, hi = n - 1;
		while ( lo < hi ) {

			const m = ( lo + hi ) >> 1;
			if ( S[ m ] < s0 ) lo = m + 1; else hi = m;

		}

		const pts = [ [ p.x ?? this.game.app.boatCtl.position.x, p.z ?? this.game.app.boatCtl.position.z ] ];
		for ( let k = 0, i = lo, lap = 0; k < n; k ++, i ++ ) {

			if ( i >= n ) {

				if ( ! path.loop ) break;
				i = 0;
				lap += L;

			}

			if ( S[ i ] + lap > s1 ) break;
			pts.push( [ path.x[ i ], path.z[ i ] ] );

		}

		if ( pts.length < 2 ) return;
		ctx.strokeStyle = 'rgba(61,255,176,0.95)';
		ctx.lineWidth = 4.5 / scale;
		ctx.lineCap = 'round';
		ctx.beginPath();
		pts.forEach( ( q, i ) => i ? ctx.lineTo( q[ 0 ], q[ 1 ] ) : ctx.moveTo( q[ 0 ], q[ 1 ] ) );
		ctx.stroke();
		// arrowheads: every ~45 m of map and at the end
		ctx.fillStyle = 'rgba(61,255,176,0.95)';
		const head = ( a, b ) => {

			const dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], d = Math.hypot( dx, dz ) || 1;
			const ux = dx / d, uz = dz / d, sz = 9 / scale;
			ctx.beginPath();
			ctx.moveTo( b[ 0 ] + ux * sz, b[ 1 ] + uz * sz );
			ctx.lineTo( b[ 0 ] - ux * sz * 0.6 - uz * sz * 0.8, b[ 1 ] - uz * sz * 0.6 + ux * sz * 0.8 );
			ctx.lineTo( b[ 0 ] - ux * sz * 0.6 + uz * sz * 0.8, b[ 1 ] - uz * sz * 0.6 - ux * sz * 0.8 );
			ctx.closePath();
			ctx.fill();

		};
		let acc = 0;
		for ( let i = 1; i < pts.length - 1; i ++ ) {

			acc += Math.hypot( pts[ i ][ 0 ] - pts[ i - 1 ][ 0 ], pts[ i ][ 1 ] - pts[ i - 1 ][ 1 ] );
			if ( acc > 45 ) {

				acc = 0;
				head( pts[ i - 1 ], pts[ i ] );

			}

		}

		head( pts[ pts.length - 2 ], pts[ pts.length - 1 ] );

	}

	// the course map, heading up, centred on you; the field as dots
	_map( race ) {

		const c = this.mapEl, ctx = c.getContext( '2d' );
		const W = c.width, H = c.height;
		const path = race.path, b = this.game.app.boatCtl;
		const scale = Math.min( 0.32, 180 / Math.max( 300, Math.sqrt( path.length * 260 ) ) ) * ( path.length > 3000 ? 1 : 1.3 );
		const yaw = b.getYaw();
		ctx.clearRect( 0, 0, W, H );
		ctx.save();
		ctx.beginPath();
		ctx.arc( W / 2, H / 2, W / 2 - 4, 0, Math.PI * 2 );
		ctx.clip();
		// heading up: your bow points up the map, starboard to the right
		//   canvas x = d . starboard, canvas y = - d . forward  (forward ( sin, cos ), starboard ( -cos, sin ))
		const cy = Math.cos( yaw ), sy = Math.sin( yaw );
		const A = - cy * scale, B = - sy * scale, C = sy * scale, D = - cy * scale;
		const ox = W / 2, oy = H / 2 + 30, px = b.position.x, pz = b.position.z;
		ctx.setTransform( A, B, C, D, ox - ( A * px + C * pz ), oy - ( B * px + D * pz ) );
		// the course
		ctx.lineJoin = 'round';
		ctx.strokeStyle = 'rgba(255,255,255,0.18)';
		ctx.lineWidth = path.track.width / scale * 0.08 + 10 / scale;
		ctx.beginPath();
		for ( let i = 0; i < path.n; i += 3 ) i === 0 ? ctx.moveTo( path.x[ i ], path.z[ i ] ) : ctx.lineTo( path.x[ i ], path.z[ i ] );
		if ( path.loop ) ctx.closePath();
		ctx.stroke();
		ctx.strokeStyle = 'rgba(120,230,255,0.4)';
		ctx.lineWidth = 2 / scale;
		ctx.stroke();
		// the way on: from you through the next gate to the one after, bright, with arrowheads (where a
		// course folds back on itself the faint lines cross; this one says which is yours)
		const p = this.game.player;
		const NG = path.gates.length;
		const ng = p.nextGate % NG;
		const after = path.loop ? ( ng + 1 ) % NG : Math.min( ng + 1, NG - 1 );
		if ( ! p.finished ) this._route( ctx, path, p, path.gates[ after ].s, scale );
		// gates: the next one highlighted, the one after ringed
		for ( const g of path.gates ) {

			const next = g.index === ng, then = g.index === after && after !== ng;
			ctx.fillStyle = next ? '#3dffb0' : then ? 'rgba(191,233,255,0.95)' : g.index === 0 ? '#ffffff' : 'rgba(255,200,60,0.55)';
			ctx.beginPath();
			ctx.arc( g.x, g.z, ( next ? 5.5 : then ? 4 : 2.4 ) / scale, 0, Math.PI * 2 );
			ctx.fill();

		}

		// the pit pontoon
		if ( race.endurance ) {

			const P = race.endurance.pit;
			ctx.fillStyle = '#ffc21a';
			ctx.strokeStyle = '#16181b';
			ctx.lineWidth = 1.5 / scale;
			const r = 6 / scale;
			ctx.fillRect( P.x - r, P.z - r, r * 2, r * 2 );
			ctx.strokeRect( P.x - r, P.z - r, r * 2, r * 2 );

		}

		// the field
		for ( const r of race.racers ) {

			if ( ! r.active || r.isPlayer ) continue;
			ctx.fillStyle = '#ff5a5a';
			ctx.beginPath();
			ctx.arc( r.pos.x, r.pos.z, 4.2 / scale, 0, Math.PI * 2 );
			ctx.fill();

		}

		ctx.restore();
		ctx.setTransform( 1, 0, 0, 1, 0, 0 );
		// you: an arrow in the middle, pointing up
		ctx.fillStyle = '#ffd23f';
		ctx.strokeStyle = 'rgba(0,0,0,0.6)';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo( W / 2, H / 2 + 30 - 9 );
		ctx.lineTo( W / 2 + 6, H / 2 + 30 + 6 );
		ctx.lineTo( W / 2, H / 2 + 30 + 2 );
		ctx.lineTo( W / 2 - 6, H / 2 + 30 + 6 );
		ctx.closePath();
		ctx.fill();
		ctx.stroke();

	}

}

void ordinal;
