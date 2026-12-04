import { Vector3 } from '../engine/index.js';
import { VEHICLES, MPH, CLASSES } from './Vehicles.js';
import { TRACKS } from './Tracks.js';
import { EVENTS, CLASS_FIELD, AI_NAMES, AI_LIVERIES, DIFFICULTY, RIVAL_LIVERY, FORMATS, trialTargets } from './Events.js';
import { RaceState } from './RaceState.js';
import { SERIES_BY_ID, SPONSOR_BY_ID } from './Career.js';
import { Leaderboard } from './Leaderboard.js';
import { craftStats, defaultUpgrades, UPGRADE_ORDER, UPGRADES } from './Upgrades.js';
import { buildCraftAsset } from './craft/CraftFactory.js';
import { applyLivery, applySponsorDecal } from './craft/CraftMaterial.js';
import { Deliveries, DOCK_BY_ID } from './Deliveries.js';
import { SponsorRide } from './SponsorRide.js';
import { turnModel } from './Turning.js';
import { CoursePath } from './Course.js';
import { CourseView } from './CourseView.js';
import { AIRacer } from './AIRacer.js';
import { CraftFX } from './CraftFX.js';
import { RaceAudio } from './RaceAudio.js';
import { RaceCamera } from './RaceCamera.js';
import { RaceInput } from './RaceInput.js';
import { RaceHUD } from './RaceHUD.js';
import { RaceMenu } from './RaceMenu.js';
import { BoatSpray } from '../player/BoatSpray.js';
import { NetRoom, NET_HZ, NET_DELAY } from './Net.js';

// Wake Splash: the racing game on top of Water Wars' world. Takes the place of Water Wars' Game:
//
//   menu    your craft afloat off the pier, the camera turning round it; the menus over it (career,
//           garage, dealership, free ride, settings)
//   free    free ride: your craft, anywhere on the water
//   race    an event: the flyover, the start lights, the race (gates, laps, the field), the finish, results
//           (a championship round: its season's named field, points; an endurance race: fuel, wear and
//           the pit pontoon; a sponsor's bonuses), or an online race against other players (Net.js: their
//           craft where their games say they are; the lights on the server's clock; the server's results)
//
// It owns the camera (RaceCamera), drives the player's craft (App.boatCtl, a CraftController), runs the
// AI field and the course, and keeps the career save (RaceState).

export const SEA_PRESETS = {
	Calm: { wind: 3.5, fetch: 40, chop: 0.75, swell: 0.28, surf: 0.18, period: 11, whitecaps: 0.2, clouds: 0.35 },
	Breezy: { wind: 7, fetch: 120, chop: 0.9, swell: 0.48, surf: 0.34, period: 9, whitecaps: 0.5, clouds: 0.45 },
	Choppy: { wind: 11, fetch: 260, chop: 1.0, swell: 0.62, surf: 0.5, period: 8.5, whitecaps: 0.7, clouds: 0.55 },
	Rough: { wind: 15, fetch: 500, chop: 1.1, swell: 0.82, surf: 0.7, period: 10, whitecaps: 0.9, clouds: 0.7 },
};

const SHOWROOM = { x: 18, z: 150, heading: Math.PI * 0.82 };

// an endurance race's numbers: the pit pontoon, the tank (m of flat-out running: the stops it takes),
// the fill rate (a full tank in 7 s), the wear (half the engine's condition over the race, flat out with
// no stop)
export function raceEndurance( path, terrain, laps, stops ) {

	const pit = path.pitBox( terrain ), tank = path.enduranceTank( laps, stops, pit.s );
	return { pit, tank, refuel: tank / 7, wear: 0.5 / ( laps * path.length ), laps, L: path.length, stops };

}
const GATE_MARGIN = 2.5; // m of slack either side of a gate
const MISS_PENALTY = 3; // s
const _v = new Vector3(), _w = new Vector3(), _a = new Vector3(), _b = new Vector3();
const wrapA = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );

export class RaceGame {

	constructor( app ) {

		this.app = app;
		this.state = new RaceState().load();
		this.board = new Leaderboard( this.state ); // the online leaderboard (posts once you join)
		this.ownsCamera = true;
		this.mats = app.craftMats;
		this.glass = app.craftGlass;
		this.course = new CourseView( { scene: app.scene, query: app.query } );
		this.deliveries = new Deliveries( this ); // the optional delivery side jobs (free ride)
		this.sponsorRide = new SponsorRide( this ); // your sponsor's zone pay
		this.ai = [];
		for ( let i = 1; i < this.mats.length; i ++ ) this.ai.push( new AIRacer( { scene: app.scene, query: app.query, material: this.mats[ i ], glass: this.glass, index: i } ) );
		// every racer gets a water mask: no sea drawn inside its hull (footwells, cockpits) whatever the waves do
		const sr = app.sceneRenderer, hv = app.boat.asset && app.boat.asset.hullVolume;
		if ( sr && sr.addHullMask && hv ) for ( const r of this.ai ) {

			sr.addHullMask( hv, r.visual.group );
			r.mask = sr.hullMasks[ sr.hullMasks.length - 1 ];

		}

		for ( const r of this.ai ) r.onLand = ( r2, s ) => {

			r2._landing = s;

		};

		this.fx = new CraftFX( app.spray );
		this.audio = new RaceAudio( app.audio );
		this.cam = new RaceCamera( app );
		this.cam.mode = this.state.settings.camera || 'chase';
		this.controls = new RaceInput( app.input );
		this.mode = 'menu';
		this.race = null;
		this.paused = false;
		this.time = 0;
		this.player = { isPlayer: true, active: true, index: 0, name: 'You', number: 7, s: 0, lap: 0, progress: 0, lat: 0, nextGate: 1, gateLap: 0, finished: false, penalty: 0, lapTimes: [], beam: 1.2 };
		this.nitro = 0;
		this.trimLevel = 0;
		this.hud = null;
		this.menu = null;
		this.preview = null; // a dealership craft shown in the showroom
		this.homeOpen = null; // the home menu over free ride (Tab): where you were, to go back to
		this.net = null; // the online race room you're in (Net.js)
		const b = app.boatCtl;
		b.onSlam = ( s ) => {

			if ( app.audio ) app.audio.hullSlap( s );
			this.cam.kick( s * 0.8 );

		};
		b.onLand = ( s ) => {

			this._landing = s;

		};

		this._craftId = null;
		this.ready = this.setPlayerCraft( this.state.selected, { place: true } );
		this.state.onChange( () => this.onSaveChange() );

	}

	// ---------------------------------------------------------------- the player's craft

	// show / drive craft `id` (owned: its upgrades and paint; or a dealership preview / test ride)
	async setPlayerCraft( id, { place = false, preview = false } = {} ) {

		const app = this.app;
		const asset = await buildCraftAsset( id );
		const def = VEHICLES[ id ];
		const g = this.state.craft( id );
		const ups = g ? g.upgrades : defaultUpgrades();
		const livery = g ? g.livery : { ...( def.livery || {} ) };
		app.boat.setAsset( asset );
		const b = app.boatCtl;
		b.setCraft( def, asset.lines, craftStats( id, ups ) );
		applyLivery( this.mats[ 0 ], { ...livery, number: this.state.number }, asset.livery );
		this.applySponsorDecal();
		// the hull's spray contacts, its wake footprint and the water mask follow the hull
		app.boatSpray = new BoatSpray( { boat: b, spray: app.spray } );
		app.boatSpray.scale = 0.35;
		if ( app.wake && app.wake.setHull ) app.wake.setHull( asset.lines );
		const sr = app.sceneRenderer, hm = sr && sr.hullMasks && sr.hullMasks.find( ( h ) => h.object === app.boat.group );
		if ( hm && asset.hullVolume ) {

			hm.mesh.geometry = asset.hullVolume;
			asset.hullVolume.computeBoundingBox();
			asset.hullVolume.computeBoundingSphere();
			hm.box = asset.hullVolume.boundingBox.clone().expandByScalar( 0.05 );
			hm.sphere = asset.hullVolume.boundingSphere;

		}

		this.audio.setPlayer( def.sound );
		this.player.def = def;
		this.player.beam = asset.lines.p.B;
		this.player.length = asset.lines.length;
		this._craftId = id;
		this._preview = preview;
		this.nitro = craftStats( id, ups ).bottle;
		this.trimLevel = 0;
		b.trimTarget = 0;
		if ( place ) this.toShowroom();
		return asset;

	}

	toShowroom() {

		const b = this.app.boatCtl;
		b.place( SHOWROOM.x, SHOWROOM.z, SHOWROOM.heading );
		b.moored = true;
		b.mooring.anchor.set( SHOWROOM.x, 0, SHOWROOM.z );
		b.mooring.heading = SHOWROOM.heading;
		b.driven = true;
		b.hold = true;
		b.berth = { position: new Vector3( SHOWROOM.x, 0, SHOWROOM.z ), heading: SHOWROOM.heading };
		this.cam.orbitInit = false;

	}

	// your sponsor's decal on your craft (none without a contract)
	applySponsorDecal() {

		const c = this.state.sponsor, sp = c && SPONSOR_BY_ID[ c.id ];
		applySponsorDecal( this.mats[ 0 ], sp ? sp.color : null );

	}

	onSaveChange() {

		this.applySponsorDecal();
		// paint or upgrades changed on the craft in use: show them
		const id = this._craftId;
		if ( ! id || this._preview || this.mode === 'race' ) return;
		const g = this.state.craft( id );
		if ( ! g ) return;
		const asset = this.app.boat.asset;
		applyLivery( this.mats[ 0 ], { ...g.livery, number: this.state.number }, asset.livery );
		this.app.boatCtl.stats = null;
		this.app.boatCtl.setCraft( VEHICLES[ id ], asset.lines, craftStats( id, g.upgrades ) );
		this.nitro = craftStats( id, g.upgrades ).bottle;

	}

	// ---------------------------------------------------------------- modes

	toMenu() {

		this.homeOpen = null;
		if ( this.state._dirty ) this.state.saveQuiet();
		this.endRace();
		this.mode = 'menu';
		this.paused = false;
		this.app.input.enabled = true;
		if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();
		const id = this.state.selected;
		if ( id !== this._craftId || this._preview ) this.setPlayerCraft( id, { place: true } );
		else this.toShowroom();
		this.conditions( 'Breezy', 16.4 );
		if ( this.hud ) this.hud.setMode( 'menu' );
		if ( this.menu ) this.menu.show( 'main' );

	}

	// free ride: dock = a delivery dock's id to start beside it (the side jobs menu)
	async freeRide( id = null, { dock = null } = {} ) {

		// from the home menu over free ride: carry on where you were
		if ( this.homeOpen && ! id && ! dock ) return this.backToWater();
		this.homeOpen = null;
		this.endRace();
		if ( id && id !== this._craftId ) await this.setPlayerCraft( id, { preview: ! this.state.owns( id ) } );
		const b = this.app.boatCtl;
		b.moored = false;
		b.hold = false;
		b.driven = true;
		const d = dock && DOCK_BY_ID[ dock ];
		if ( d ) {

			// off the dock on its seaward side, pointing along it
			const a = Math.atan2( d.x, d.z + 200 );
			b.place( d.x + Math.sin( a ) * 14, d.z + Math.cos( a ) * 14, a + Math.PI / 2 );

		} else b.place( SHOWROOM.x, SHOWROOM.z + 20, 0.12 ); // out of the bay, pointing out to sea (the showroom heading faces the beach, for the menu's view)
		this.mode = 'free';
		this.paused = false;
		this.cam.init = false;
		if ( this.menu ) this.menu.hide();
		if ( this.hud ) this.hud.setMode( 'free' );
		this.app.input.requestLock && this.app.input.requestLock();
		this.toast( `${ VEHICLES[ this._craftId ].name } · free ride · Esc for the menu`, 3500 );

	}

	conditions( sea, hour ) {

		const app = this.app;
		const c = SEA_PRESETS[ sea ] || SEA_PRESETS.Calm;
		if ( app.ui && app.ui.applyConditions ) app.ui.applyConditions( { ...c, windDir: 200 }, { panel: false } );
		if ( Number.isFinite( hour ) ) app.settings.timeOfDay = hour;

	}

	// ---------------------------------------------------------------- races

	eligible( ev ) {

		return Object.keys( this.state.garage ).filter( ( id ) => VEHICLES[ id ].class === ev.class );

	}

	async startEvent( ev, { craft = null, quick = false } = {} ) {

		const st = this.state;
		const elig = this.eligible( ev );
		const id = craft && elig.includes( craft ) ? craft : elig.includes( st.selected ) ? st.selected : elig[ 0 ];
		if ( ! id ) return { error: 'You need a craft of this class' };
		// a championship round: its season's field, in order
		const prog = ev.series ? st.series[ ev.series ] : null;
		if ( ev.series && ( ! prog || prog.done || prog.round !== ev.round ) ) return { error: 'Start the championship first' };
		if ( ! quick ) st.select( id );
		this.homeOpen = null;
		this.endRace();
		if ( this.menu ) this.menu.loading( true, `Heading to ${ TRACKS[ ev.track ].name }…` );
		await this.setPlayerCraft( id );
		const track = TRACKS[ ev.track ];
		this.conditions( ev.sea || track.sea, ev.time ?? track.time );
		const path = new CoursePath( track, this.app.terrainData, { reverse: !! ev.reverse } );
		this.course.show( path );
		const format = ev.format || ( track.drag ? 'drag' : track.loop === false ? 'sprint' : 'circuit' );
		// the field (a time trial is you alone; a duel one rival)
		const diff = DIFFICULTY[ st.settings.difficulty ] || DIFFICULTY.normal;
		const n = format === 'timetrial' ? 0 : format === 'duel' ? 1 : prog ? Math.min( this.ai.length, prog.roster.length ) : Math.min( this.ai.length, ( ev.field || 6 ) - 1 );
		let pool = CLASS_FIELD[ ev.class ] || [ id ];
		// a rival brings the class's fastest craft
		if ( format === 'duel' ) pool = [ pool.slice().sort( ( a, b2 ) => VEHICLES[ b2 ].topSpeed - VEHICLES[ a ].topSpeed )[ 0 ] ];
		const L = Math.max( 3.3, ...pool.map( ( v ) => VEHICLES[ v ].hull.L ), VEHICLES[ id ].hull.L );
		const abreast = track.drag || format === 'duel' ? Math.max( 2, n + 1 ) : L > 7 ? 2 : 3;
		const grid = path.grid( n + 1, Math.max( 9, L * 1.8 ), abreast );
		const pSlot = n === 0 ? 0 : track.drag || format === 'duel' ? Math.floor( ( n + 1 ) / 2 ) : Math.min( n, Math.floor( n * 0.6 ) + 1 );
		const names = AI_NAMES.slice().sort( () => Math.random() - 0.5 );
		const livs = AI_LIVERIES.slice().sort( () => Math.random() - 0.5 );
		let gi = 0;
		for ( let i = 0; i < this.ai.length; i ++ ) {

			const r = this.ai[ i ];
			if ( i >= n ) {

				r.hide();
				continue;

			}

			if ( gi === pSlot ) gi ++;
			const ros = prog ? prog.roster[ i ] : null;
			const vid = ros && VEHICLES[ ros.vid ] ? ros.vid : pool[ ( i + Math.floor( Math.random() * pool.length ) ) % pool.length ];
			const lvl = Math.max( 0, ( ev.ai || 0 ) + diff.ai + ( Math.random() - 0.5 ) * 1.2 );
			const ups = defaultUpgrades();
			for ( const k of UPGRADE_ORDER ) ups[ k ] = Math.max( 0, Math.min( UPGRADES[ k ].levels.length - 1, Math.round( lvl * ( k === 'nitrous' || k === 'turbo' ? 0.6 : 1 ) + ( Math.random() - 0.5 ) ) ) );
			const asset = await buildCraftAsset( vid );
			const rival = format === 'duel';
			const skill = Math.max( 0.05, Math.min( 1, ( ros ? ros.skill + ( Math.random() - 0.5 ) * 0.06 : ( ev.skill || 0.5 ) + ( rival ? 0 : ( Math.random() - 0.5 ) * 0.25 ) ) + diff.skill ) );
			let number;
			do number = 2 + Math.floor( Math.random() * 97 ); while ( number === st.number );
			if ( rival ) number = 1;
			if ( ros ) number = ros.number;
			const livery = rival ? RIVAL_LIVERY : ros ? AI_LIVERIES[ ros.liv % AI_LIVERIES.length ] : livs[ i % livs.length ];
			r.setup( { id: vid, upgrades: ups, livery, name: rival ? ( ev.rival || 'The Rival' ) : ros ? ros.name : names[ i ], number, skill, asset } );
			r.eliminated = false;
			if ( r.mask && asset.hullVolume ) {

				r.mask.mesh.geometry = asset.hullVolume;
				asset.hullVolume.computeBoundingBox();
				asset.hullVolume.computeBoundingSphere();
				r.mask.box = asset.hullVolume.boundingBox.clone().expandByScalar( 0.05 );
				r.mask.sphere = asset.hullVolume.boundingSphere;

			}

			r.place( grid[ gi ], path );
			r.finished = false;
			gi ++;

		}

		// the player on the grid
		const b = this.app.boatCtl;
		const slot = grid[ pSlot ];
		b.moored = false;
		b.driven = true;
		b.hold = true;
		b.place( slot.x, slot.z, slot.yaw );
		b.berth = { position: new Vector3( slot.x, 0, slot.z ), heading: slot.yaw };
		const p = this.player;
		Object.assign( p, { name: st.name || 'You', number: st.number, finished: false, finishTime: null, penalty: 0, lapTimes: [], lap: 0, nextGate: 1, gateLap: 0, lastGate: 0, wrongT: 0, missed: 0, misses: [], eliminated: false, elimPlace: 0, fuel: null, cond: 1, pits: 0, inPit: false, pitForgive: false, lastStop: 0 } );
		const pr = path.project( slot.x, slot.z );
		p.s = path.loop && pr.s > path.length / 2 ? pr.s - path.length : pr.s;
		p.progress = p.s;
		const laps = ! path.loop ? 1 : ( ev.laps || track.laps );
		const myStats = craftStats( id, st.craft( id ).upgrades );
		const turn = turnModel( VEHICLES[ id ], myStats );
		this.race = {
			ev, path, track, format, laps, phase: 'intro', t: 0, time: 0, lapStart: 0,
			racers: [ p, ...this.ai.filter( ( r ) => r.active ) ], results: null, quick,
			grid, finishAt: null, elimRound: 0,
			targets: format === 'timetrial' ? trialTargets( path, laps, myStats.topMph, turn ) : null,
			endurance: null,
		};
		// endurance: a tank that lasts the race over ( stops + 1 ) flat out, the pit pontoon past the line
		if ( format === 'endurance' && path.loop ) {

			const E = raceEndurance( path, this.app.terrainData, laps, ev.stops || 1 );
			const tank = E.tank;
			this.race.endurance = E;
			p.fuel = tank;
			for ( const r of this.race.racers ) if ( ! r.isPlayer ) {

				r.fuel = tank;
				r.tank = tank;
				r.cond = 1;

			}

			this.course.showPit( E.pit );

		}

		this.audio.setAI( this.race.racers.filter( ( r ) => ! r.isPlayer ) );
		this.mode = 'race';
		this.paused = false;
		if ( this.menu ) {

			this.menu.loading( false );
			this.menu.hide();

		}

		if ( this.hud ) {

			this.hud.startRace( this.race );
			const F = FORMATS[ format ], T = this.race.targets, E = this.race.endurance;
			const sub = T ? `Gold ${ fmt( T.gold ) } · Silver ${ fmt( T.silver ) } · Bronze ${ fmt( T.bronze ) }` : format === 'duel' ? `vs ${ ev.rival || 'your rival' }`
				: E ? `${ ev.stops || 1 } stop${ ( ev.stops || 1 ) > 1 ? 's' : '' } flat out · the pit is past the line on the ${ E.pit.side > 0 ? 'left' : 'right' }` : prog ? `Round ${ ev.round + 1 } of ${ SERIES_BY_ID[ ev.series ].rounds.length }` : F.blurb;
			this.hud.flash( `${ prog ? SERIES_BY_ID[ ev.series ].name.toUpperCase() : F.name.toUpperCase() }${ ev.reverse ? ' · REVERSE' : '' }`, 3200, 'lap', sub );

		}
		// the flyover: from ahead of the grid, along it, to behind the player
		const head = path.at( 30 );
		this._fly = {
			a: new Vector3( head.x + head.nx * 25, 9, head.z + head.nz * 25 ),
			b: new Vector3( slot.x - Math.sin( slot.yaw ) * 14, 3.2, slot.z - Math.cos( slot.yaw ) * 14 ),
			look: new Vector3( slot.x, 0.8, slot.z ),
		};
		this.nitro = craftStats( id, st.craft( id ).upgrades ).bottle;
		this.trimLevel = 0;
		b.trimTarget = 0;
		this.cam.init = false;
		return { ok: true };

	}

	restartRace() {

		if ( ! this.race || this.race.net ) return;
		this.startEvent( this.race.ev );

	}

	endRace() {

		this.app.boatCtl.powerMul = 1;
		if ( ! this.race ) return;
		this.race = null;
		this.course.show( null );
		for ( const r of this.ai ) {

			r.hide();
			r.remote = false;

		}

		this.audio.stopAll();
		if ( this.hud ) this.hud.endRace();

	}

	// ---------------------------------------------------------------- per frame

	// before the physics: the controls
	preUpdate( dt ) {

		const app = this.app, b = app.boatCtl;
		const c = this.controls.read();
		this.ctl = c;
		if ( c.pause && this.mode !== 'menu' ) this.togglePause();
		else if ( c.home && this.mode !== 'menu' ) this.toggleHome();
		if ( this.paused ) {

			b.setInput( 0, 0, dt );
			return;

		}

		if ( this.mode === 'menu' ) {

			b.setInput( 0, 0, dt );
			return;

		}

		if ( c.camera ) {

			const m = this.cam.cycle();
			this.state.settings.camera = m;
			this.toast( { chase: 'Chase camera', far: 'Far chase camera', hood: 'Bow camera', rider: 'Rider camera' }[ m ], 1200 );

		}

		const racing = this.mode === 'free' || ( this.race && ( this.race.phase === 'go' || this.race.phase === 'countdown' || this.race.phase === 'done' ) );
		const finished = this.race && this.player.finished;
		let throttle = c.throttle > 0 ? c.throttle : c.brake > 0 ? - c.brake : 0;
		if ( finished ) throttle = Math.min( throttle, 0.35 );
		if ( ! racing ) throttle = 0;
		b.setInput( throttle, c.steer, dt );
		// trim
		if ( c.trimUp ) this.trimLevel = Math.min( 2, this.trimLevel + 1 );
		if ( c.trimDown ) this.trimLevel = Math.max( - 2, this.trimLevel - 1 );
		b.trimTarget = this.trimLevel / 2;
		// nitrous: burns the bottle, refilled a little each lap
		const can = this.nitro > 0 && c.nitro && throttle > 0.5 && ! b.hold;
		b.boost = can ? 1 : 0;
		if ( can ) this.nitro = Math.max( 0, this.nitro - dt );
		// respawn on the course
		if ( c.reset && this.mode !== 'menu' ) this.respawn();

	}

	togglePause( force ) {

		// the home menu is open: Esc goes back to the water, where you were
		if ( this.homeOpen ) return this.toggleHome( false );
		const on = force ?? ! this.paused;
		if ( on === this.paused ) return;
		this.paused = on;
		if ( on ) {

			if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();
			if ( this.menu ) this.menu.show( 'pause' );

		} else if ( this.menu ) this.menu.hide();

	}

	// Tab: the home menu (career, garage, dealership, side jobs, ...) over free ride, without leaving your
	// spot: the craft holds where it is (a look in the garage or dealership may show a craft at the
	// showroom), and back on the water puts you where you were, heading the same way, in the craft you
	// have selected. In a race it's the pause menu.
	toggleHome( force ) {

		if ( this.mode === 'race' ) return this.togglePause( force );
		const on = force ?? ! this.homeOpen;
		if ( on === !! this.homeOpen ) return;
		if ( on ) {

			if ( this.mode !== 'free' ) return;
			const b = this.app.boatCtl;
			this.homeOpen = { x: b.position.x, z: b.position.z, yaw: b.getYaw(), craft: this._craftId };
			this.paused = true;
			if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();
			if ( this.menu ) this.menu.show( 'main' );

		} else this.backToWater();

	}

	async backToWater() {

		const spot = this.homeOpen;
		this.homeOpen = null;
		if ( ! spot || this.mode !== 'free' ) return;
		if ( this.menu ) this.menu.loading( true, 'Back on the water…' );
		const id = this.state.selected;
		if ( id !== this._craftId || this._preview ) await this.setPlayerCraft( id );
		const b = this.app.boatCtl;
		b.moored = false;
		b.hold = false;
		b.driven = true;
		if ( Math.hypot( b.position.x - spot.x, b.position.z - spot.z ) > 0.5 || spot.craft !== this._craftId ) {

			b.place( spot.x, spot.z, spot.yaw );
			this.cam.init = false;

		}

		this.paused = false;
		if ( this.menu ) {

			this.menu.loading( false );
			this.menu.hide();

		}

		if ( this.hud ) this.hud.setMode( 'free' );
		this.app.input.requestLock && this.app.input.requestLock();

	}

	respawn() {

		const b = this.app.boatCtl;
		if ( this.race && this.race.phase !== 'intro' ) {

			const path = this.race.path, p = this.player;
			const g = path.gates[ ( p.nextGate - 1 + path.gates.length ) % path.gates.length ];
			const at = path.at( g.s );
			b.place( at.x, at.z, Math.atan2( at.tx, at.tz ) );
			this.toast( 'Back on the course', 1500 );

		} else if ( this.mode === 'free' ) {

			// the nearest water 3 m deep (beached or on the rocks: off them), pointing out to deeper water
			const T = this.app.terrainData, x0 = b.position.x, z0 = b.position.z;
			const depth = ( x, z ) => - T.heightAt( x, z );
			let best = null;
			if ( depth( x0, z0 ) >= 3 ) best = [ x0, z0 ];
			for ( let r = 8; ! best && r < 600; r += 8 ) for ( let k = 0; k < 24; k ++ ) {

				const a = k / 24 * Math.PI * 2, x = x0 + Math.sin( a ) * r, z = z0 + Math.cos( a ) * r;
				if ( depth( x, z ) >= 3 ) {

					best = [ x, z ];
					break;

				}

			}

			if ( ! best ) best = [ SHOWROOM.x, SHOWROOM.z ];
			// face the way the water gets deeper
			let yaw = b.getYaw(), dmax = - Infinity;
			for ( let k = 0; k < 16; k ++ ) {

				const a = k / 16 * Math.PI * 2, d = depth( best[ 0 ] + Math.sin( a ) * 40, best[ 1 ] + Math.cos( a ) * 40 );
				if ( d > dmax ) {

					dmax = d;
					yaw = a;

				}

			}

			b.place( best[ 0 ], best[ 1 ], yaw );
			this.cam.init = false;

		}

	}

	update( dt ) {

		const app = this.app;
		this.time += dt;
		if ( ! this.hud && app.ui && app.ui.ui && typeof document !== 'undefined' ) {

			this.hud = new RaceHUD( this );
			this.menu = new RaceMenu( this );
			this.hud.setMode( this.mode );

		}

		const b = app.boatCtl;
		// keep the walker (wildlife and audio read it) with the craft
		app.player.mode = 'boat';
		app.player.position.copy( b.position );
		this.fx.begin( dt );
		const race = this.race;
		if ( race && ( ! this.paused || race.net ) ) this.updateRace( dt, race ); // (online, the race goes on behind the pause menu)
		// the player's spray: the bow burying into a crest (the hull's immersion rising fast), landings, the rooster tail
		const imm = b.immersion || 0;
		const dImm = ( imm - ( this._imm ?? imm ) ) / Math.max( dt, 1e-3 );
		this._imm = imm;
		this._impactT = Math.max( 0, ( this._impactT || 0 ) - dt );
		let impact = 0;
		if ( ! b.airborne && this._impactT === 0 && dImm > 2.5 && b.speed > 6 ) {

			impact = Math.min( 1, ( dImm - 2.5 ) / 6 ) * Math.min( 1, b.speed / 14 );
			this._impactT = 0.3;
			this.cam.kick( impact * 0.35 );

		}

		this.fx.craft( {
			pos: b.position, quat: b.quaternion, vel: b.velocity, speed: Math.max( 0, b.forwardSpeed ), def: this.player.def || VEHICLES.sprite,
			anchors: app.boat.asset ? app.boat.asset.anchors : { rooster: b.model.propeller }, airborne: b.airborne, throttle: Math.max( 0, b.throttle ) * ( b.hold ? 0 : 1 ), dist: 0,
			lines: b.lines, landing: this._landing || 0, impact, yawRate: b.angular ? b.angular.y : 0,
		} );
		if ( this._landing > 0.3 ) this.cam.kick( this._landing * 0.6 );
		if ( this.mode === 'free' ) this.deliveries.knock( Math.max( this._landing || 0, impact ) );
		this._landing = 0;
		// rider lean / tuck on the player's craft
		const rig = app.boat;
		rig.lean = b.vis ? b.vis.roll : 0;
		rig.tuck = Math.min( 1, Math.max( 0, b.forwardSpeed ) / 25 );
		// the other craft's wakes
		if ( app.trails ) {

			const list = [];
			if ( race ) for ( const r of race.racers ) {

				if ( r.isPlayer || ! r.active || ! r.asset ) continue;
				list.push( { key: r, x: r.pos.x, z: r.pos.z, fx: Math.sin( r.yaw ), fz: Math.cos( r.yaw ), u: r.airborne ? 0 : r.u, L: r.asset.lines.length, B: r.asset.lines.p.B } );

			}

			app.trails.update( this.time, list, app.camera.position );

		}

		// AI spray
		if ( race ) for ( const r of race.racers ) {

			if ( r.isPlayer || ! r.active ) continue;
			const d = Math.hypot( r.pos.x - app.camera.position.x, r.pos.z - app.camera.position.z );
			if ( d > 400 ) continue;
			_v.set( r.pos.x, r.y, r.pos.z );
			this.fx.craft( { pos: _v, quat: r.quaternion, vel: r.vel, speed: r.u, def: r.def, anchors: r.asset.anchors, airborne: r.airborne, throttle: Math.max( 0, r.throttle ), dist: d, lines: r.asset.lines, landing: r._landing || 0, impact: r._impact || 0, yawRate: r.yawRate || 0 } );
			r._landing = 0;
			r._impact = 0;

		}

		this.course.update( dt, app.camera );
		this.deliveries.update( dt );
		this.sponsorRide.update( dt );
		this.audio.update( dt, { player: b, racers: race ? race.racers : null, camera: app.camera, active: this.mode !== 'menu' && ! this.paused } );
		if ( this.hud ) this.hud.update( dt );
		if ( this.menu ) this.menu.update( dt );
		// distance logged for the stats
		if ( this.mode !== 'menu' ) this.state.stats.distance += b.speed * dt;

	}

	updateRace( dt, race ) {

		const b = this.app.boatCtl, p = this.player, path = race.path;
		race.t += dt;
		// ---- phases
		if ( race.net ) this.netPhases( race );
		else if ( race.phase === 'intro' ) {

			b.hold = true;
			if ( race.t > 3.2 || ( this.ctl && this.ctl.any && race.t > 0.6 ) ) {

				race.phase = 'countdown';
				race.t = 0;
				this._lights = 4;

			}

		} else if ( race.phase === 'countdown' ) {

			b.hold = true;
			const left = 3 - Math.floor( race.t );
			if ( left !== this._lights && left >= 0 ) {

				this._lights = left;
				if ( left > 0 ) {

					this.audio.countdown( left );
					if ( this.hud ) this.hud.flash( String( left ), 900, 'count' );

				}

			}

			if ( race.t >= 3 ) {

				race.phase = 'go';
				race.t = 0;
				race.time = 0;
				race.lapStart = 0;
				b.hold = false;
				this.audio.countdown( 0 );
				if ( this.hud ) this.hud.flash( 'GO!', 1100, 'go' );

			}

		} else if ( race.phase === 'go' || race.phase === 'done' ) {

			race.time += dt;
			b.hold = false;

		}

		const go = race.phase === 'go' || race.phase === 'done';
		// ---- the player along the course
		this.trackPlayer( race, dt );
		this.updatePit( race, dt );
		if ( race.net ) this.netSend( race, dt );
		// ---- the AI
		const ctx = this._ctx || ( this._ctx = {} );
		ctx.path = path; ctx.go = go; ctx.countdown = race.phase === 'countdown'; ctx.time = this.time; ctx.racers = race.racers; ctx.terrain = this.app.terrainData;
		ctx.endurance = race.endurance;
		for ( const r of race.racers ) {

			if ( r.isPlayer || ! r.active ) continue;
			// another player online: where their game says they were a moment ago
			if ( r.remote ) {

				r.netStep( dt, race.time - NET_DELAY );
				continue;

			}

			// a little rubber band, so a race stays a race
			const gap = r.progress - p.progress;
			const diff = DIFFICULTY[ this.state.settings.difficulty ] || DIFFICULTY.normal;
			ctx.rubber = gap > 140 ? 1 - diff.rubber - 0.01 : gap < - 160 ? 1 + diff.rubber + 0.01 : 1;
			r.update( dt, ctx );
			if ( ! r.finished && ! r.eliminated && go && r.progress >= race.laps * path.length - ( path.loop ? 0 : 0.5 ) ) {

				r.finished = true;
				r.finishTime = race.time;

			}

			r.lap = path.loop ? Math.max( 0, Math.floor( r.progress / path.length ) ) : 0;

		}

		// ---- contact: craft against craft, and the marks
		this.collide( race );
		// ---- elimination: each time the leader completes a lap, whoever is last is out
		if ( race.format === 'elimination' && go && path.loop ) {

			const alive = race.racers.filter( ( r ) => r.active && ! r.eliminated && ! r.finished );
			if ( alive.length > 1 ) {

				const leader = alive.reduce( ( a, b2 ) => b2.progress > a.progress ? b2 : a );
				const done = Math.floor( leader.progress / path.length );
				if ( done > race.elimRound && race.elimRound < race.laps - 1 ) {

					race.elimRound ++;
					const last = alive.reduce( ( a, b2 ) => b2.progress < a.progress ? b2 : a );
					last.eliminated = true;
					last.elimPlace = alive.length;
					last.elimLap = race.elimRound;
					last.finished = true;
					last.finishTime = race.time;
					if ( last.isPlayer ) {

						this.audio.miss();
						if ( this.hud ) this.hud.flash( 'ELIMINATED', 2600, 'warn', `Out in ${ ordinal( last.elimPlace ) }` );
						race.phase = 'done';
						race.finishAt = this.time - 6;

					} else if ( this.hud ) this.hud.flash( `${ last.name.toUpperCase() } IS OUT`, 1600, 'lap', `${ alive.length - 1 } left` );

				}

			}

		}

		// ---- standings
		const order = race.racers.filter( ( r ) => r.active ).slice().sort( ( a, b2 ) => {

			if ( a.eliminated || b2.eliminated ) {

				if ( a.eliminated && b2.eliminated ) return a.elimPlace - b2.elimPlace;
				return a.eliminated ? 1 : - 1;

			}

			if ( a.finished && b2.finished ) return ( a.finishTime + ( a.penalty || 0 ) ) - ( b2.finishTime + ( b2.penalty || 0 ) );
			if ( a.finished ) return - 1;
			if ( b2.finished ) return 1;
			return b2.progress - a.progress;

		} );
		race.order = order;
		p.place = order.indexOf( p ) + 1;
		this.course.setNext( p.finished ? - 1 : p.nextGate % path.gates.length );
		// ---- the end: results once the player is home and the field is in (or a while after)
		if ( p.finished && race.phase === 'go' ) {

			race.phase = 'done';
			race.finishAt = this.time;

		}

		if ( race.phase === 'done' && ! race.results ) {

			if ( race.net ) {

				// online: the server calls the results (everyone home, or a minute after the first)
				if ( ! this.net ) this.finishNetRace( race, null );

			} else {

				const allIn = race.racers.every( ( r ) => ! r.active || r.finished );
				if ( allIn || this.time - race.finishAt > 9 ) this.finishRace( race );

			}

		}

	}

	// progress, gates, laps, the wrong way, the finish for the player
	trackPlayer( race, dt ) {

		const b = this.app.boatCtl, p = this.player, path = race.path, L = path.length;
		const prev = path.loop ? ( ( p.s % L ) + L ) % L : p.s;
		const pr = path.project( b.position.x, b.position.z, prev, 200 );
		if ( path.loop ) {

			let ds = pr.s - prev;
			if ( ds < - L / 2 ) ds += L;
			if ( ds > L / 2 ) ds -= L;
			p.s += ds;

		} else p.s = pr.s;

		p.lat = pr.lat;
		p.progress = p.s;
		p.pos = b.position;
		p.vel = b.velocity;
		p.u = b.forwardSpeed;
		p.y = b.position.y;
		if ( race.phase !== 'go' || p.finished ) return;
		// gates: crossing the next gate's line, between its marks (with a little slack)
		const G = path.gates;
		const gate = G[ p.nextGate % G.length ];
		const gS = ( path.loop ? p.gateLap * L : 0 ) + gate.s + ( path.loop && p.nextGate % G.length === 0 ? L : 0 );
		if ( p.s >= gS ) {

			const off = ( b.position.x - gate.x ) * gate.nx + ( b.position.z - gate.z ) * gate.nz;
			const ok = Math.abs( off ) <= gate.width / 2 + GATE_MARGIN;
			if ( ok ) this.audio.gate();
			else if ( p.pitForgive ) { /* back out of the pit lane: no penalty */ } else {

				p.penalty += MISS_PENALTY;
				p.missed ++;
				( p.misses || ( p.misses = [] ) ).push( p.s );
				this.audio.miss();
				if ( this.hud ) this.hud.flash( `MISSED GATE  +${ MISS_PENALTY }s`, 1600, 'warn' );

			}

			const gi = p.nextGate % G.length;
			if ( path.loop && gi === 0 ) {

				// across the start / finish line: a lap
				const lapTime = race.time - race.lapStart;
				race.lapStart = race.time;
				p.lapTimes.push( lapTime );
				p.gateLap ++;
				if ( p.gateLap >= race.laps ) this.playerFinished( race );
				else {

					this.audio.lap();
					const best = Math.min( ...p.lapTimes );
					if ( this.hud ) this.hud.flash( p.gateLap === race.laps - 1 ? 'FINAL LAP' : `LAP ${ p.gateLap + 1 }`, 1500, 'lap', lapTime === best && p.lapTimes.length > 1 ? `${ fmt( lapTime ) } · best lap` : fmt( lapTime ) );
					// a little nitrous back each lap
					const st = craftStats( this._craftId, ( this.state.craft( this._craftId ) || {} ).upgrades );
					this.nitro = Math.min( st.bottle, this.nitro + st.bottle * 0.35 );

				}

			} else if ( ! path.loop && gate.kind === 'finish' ) {

				p.lapTimes.push( race.time );
				this.playerFinished( race );

			}

			p.nextGate = ( p.nextGate + 1 ) % ( path.loop ? G.length : G.length + 1 );
			p.lastGate = gi;
			if ( ! p.inPit ) p.pitForgive = false;

		}

		// the wrong way
		const t = path.at( p.s );
		const along = b.velocity.x * t.tx + b.velocity.z * t.tz;
		p.wrongT = along < - 2 ? ( p.wrongT || 0 ) + dt : 0;
		if ( p.wrongT > 1.2 && this.hud ) this.hud.warn( 'WRONG WAY', 'R  back on the course' );
		// off course (far from the line): a nudge
		if ( Math.abs( p.lat ) > path.track.width * 2.5 && this.hud ) this.hud.warn( 'OFF COURSE', 'R  back on the course' );

	}

	// endurance: the player's fuel and wear, the pit stop (alongside the pontoon, nearly stopped: it fills
	// up and mends while you wait), the engine's power (worn: a little less; dry: barely moving)
	updatePit( race, dt ) {

		const b = this.app.boatCtl, p = this.player, E = race.endurance;
		if ( ! E || p.fuel === null ) {

			b.powerMul = 1;
			return;

		}

		if ( race.phase === 'go' && ! p.finished ) {

			const thr = b.hold ? 0 : Math.max( 0, b.throttle );
			const d = Math.max( 0, b.forwardSpeed ) * dt;
			p.fuel = Math.max( 0, p.fuel - d * ( 0.35 + 0.65 * Math.pow( thr, 1.5 ) ) * ( b.boost > 0 ? 1.5 : 1 ) );
			p.cond = Math.max( 0, p.cond - d * thr * E.wear - ( this._landing > 0.4 ? this._landing * 0.02 : 0 ) );
			const near = Math.hypot( b.position.x - E.pit.x, b.position.z - E.pit.z ) < 14;
			const slow = Math.abs( b.forwardSpeed ) < 4;
			if ( near && slow && ( p.inPit || p.fuel < E.tank * 0.99 || p.cond < 0.97 ) ) {

				if ( ! p.inPit ) {

					p.inPit = true;
					p.pitIn = race.time;
					p.pits ++;
					this.audio.gate();
					// the pit lane: gates missed lining up for the pontoon (the last 220 m) cost nothing
					const lane = ( p.misses || [] ).filter( ( at ) => p.s - at < 220 );
					if ( lane.length ) {

						p.misses = p.misses.filter( ( at ) => p.s - at >= 220 );
						p.missed -= lane.length;
						p.penalty = Math.max( 0, p.penalty - lane.length * MISS_PENALTY );

					}

					if ( this.hud ) this.hud.flash( 'PIT STOP', 1400, 'lap', `Filling up · hold still${ lane.length ? ' · pit lane: no penalty' : '' }` );

				}

				p.pitForgive = true;
				p.fuel = Math.min( E.tank, p.fuel + E.refuel * dt );
				p.cond = Math.min( 1, p.cond + dt * 0.25 );
				if ( p.fuel >= E.tank && p.cond >= 1 && ! p._pitFull ) {

					p._pitFull = true;
					if ( this.hud ) this.hud.flash( 'FULL · GO GO GO', 1400, 'go', `${ ( race.time - p.pitIn ).toFixed( 1 ) }s stop` );

				}

			} else if ( p.inPit ) {

				p.inPit = false;
				p._pitFull = false;
				p.lastStop = race.time - p.pitIn;

			}

		}

		b.powerMul = p.fuel > 0 ? 0.88 + 0.12 * p.cond : 0.12;

	}

	playerFinished( race ) {

		const p = this.player;
		p.finished = true;
		p.finishTime = race.time;
		if ( race.net && this.net ) {

			this.net.send( { t: 'finish', time: p.finishTime, penalty: p.penalty, best: p.lapTimes.length ? Math.min( ...p.lapTimes ) : null } );
			if ( race.racers.some( ( r ) => ! r.isPlayer && r.active && ! r.finished ) ) setTimeout( () => this.race === race && ! race.results && this.toast( 'Waiting for the others to finish…', 4000 ), 2800 );

		}
		const t = p.finishTime + p.penalty;
		if ( race.format === 'timetrial' ) {

			const T = race.targets, medal = t <= T.gold ? 1 : t <= T.silver ? 2 : t <= T.bronze ? 3 : 0;
			this.audio.finish( medal === 1 );
			if ( this.hud ) this.hud.flash( [ 'NO MEDAL', 'GOLD!', 'SILVER', 'BRONZE' ][ medal ], 2600, medal === 1 ? 'win' : 'lap', `${ fmt( t ) } · gold ${ fmt( T.gold ) }` );
			return;

		}

		const place = 1 + race.racers.filter( ( r ) => r !== p && r.finished && ! r.eliminated && r.finishTime + ( r.penalty || 0 ) < t ).length;
		this.audio.finish( place === 1 );
		if ( this.hud ) this.hud.flash( place === 1 ? 'WINNER!' : `${ ordinal( place ) } PLACE`, 2600, place === 1 ? 'win' : 'lap', `${ fmt( t ) }${ p.penalty ? ` (incl. +${ p.penalty }s)` : '' }` );

	}

	finishRace( race ) {

		const p = this.player, path = race.path;
		// anyone still out: their time estimated from where they are and their pace
		for ( const r of race.racers ) {

			if ( ! r.active || r.finished ) continue;
			const left = race.laps * path.length - r.progress;
			r.finishTime = race.time + left / Math.max( 5, r.u || 10 );
			r.finished = true;
			r.estimated = true;

		}

		// the order: the finishers by time, then the eliminated (the last one out ranked highest)
		const order = race.racers.filter( ( r ) => r.active ).sort( ( a, b2 ) => {

			if ( a.eliminated || b2.eliminated ) {

				if ( a.eliminated && b2.eliminated ) return a.elimPlace - b2.elimPlace;
				return a.eliminated ? 1 : - 1;

			}

			return ( a.finishTime + ( a.penalty || 0 ) ) - ( b2.finishTime + ( b2.penalty || 0 ) );

		} );
		const place = order.indexOf( p ) + 1;
		const ev = race.ev;
		const time = p.finishTime + p.penalty;
		const T = race.targets;
		const medal = T && ! p.eliminated ? ( time <= T.gold ? 1 : time <= T.silver ? 2 : time <= T.bronze ? 3 : 0 ) : 0;
		const prize = race.quick ? 0 : race.format === 'timetrial' ? ( medal ? ev.prizes[ medal - 1 ] || 0 : 0 ) : ( ev.prizes[ place - 1 ] || 0 );
		const bestLap = p.lapTimes.length ? Math.min( ...p.lapTimes ) : null;
		const trackKey = `${ ev.track }${ ev.reverse ? '@r' : '' }:${ ev.class }`;
		const prevRecord = this.state.records[ trackKey ];
		const res = race.quick ? { lapRecord: false, repGain: 0, ratingDelta: 0 } : this.state.recordResult( {
			eventId: ev.id, eventName: ev.name, place, prize, time, bestLap, trackKey, field: order.length, cls: ev.class,
			format: race.format, medal, craft: this._craftId, opponents: order.filter( ( r ) => ! r.isPlayer ).map( ( r ) => r.skill ?? 0.5 ),
		} );
		// a championship round: points for everyone; a sponsor's bonuses
		const series = ! race.quick && ev.series ? this.state.seriesRecord( ev.series, order.map( ( r ) => r.isPlayer ? '__you' : r.name ) ) : null;
		const sponsor = race.quick ? null : this.state.sponsorResult( { cls: ev.class, format: race.format, place, field: order.length, missed: p.missed, lapRecord: res.lapRecord, medal, first: ev.prizes[ 0 ] || 0 } );
		race.results = {
			order, place, prize, bestLap, lapRecord: res.lapRecord, prevRecord, penalty: p.penalty, missed: p.missed,
			format: race.format, medal, targets: T, time, eliminated: p.eliminated,
			repGain: res.repGain, ratingDelta: res.ratingDelta, rankUp: res.rankUp, firstWin: res.firstWin,
			series, sponsor, pits: race.endurance ? p.pits : null,
		};
		if ( this.menu ) this.menu.show( 'results', race.results );
		if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();
		// the online leaderboard (once joined): your new standing, onto the results when it answers
		if ( ! race.quick && this.board.joined ) {

			race.results.board = { pending: true };
			this.board.submit().then( ( r ) => {

				race.results.board = r;

			} ).catch( ( e ) => {

				race.results.board = { error: e.message };

			} ).finally( () => this.menu && this.menu.boardUpdate( race.results ) );

		}

	}

	// craft against craft (two circles along each hull), and against the marks
	collide( race ) {

		const b = this.app.boatCtl;
		const bodies = [];
		for ( const r of race.racers ) {

			if ( ! r.active || r.remote ) continue; // (online: no contact between players' craft)
			const isP = r.isPlayer;
			const pos = isP ? b.position : r.pos;
			const yaw = isP ? b.getYaw() : r.yaw;
			const L = isP ? ( b.lines ? b.lines.length : 3.3 ) : r.length;
			const B = isP ? ( b.lines ? b.lines.p.B : 1.2 ) : r.beam;
			const rad = B * 0.62;
			const fx = Math.sin( yaw ), fz = Math.cos( yaw );
			const off = Math.max( 0, L / 2 - rad );
			bodies.push( { r, isP, m: isP ? b.mass : r.m, rad, c: [ [ pos.x + fx * off, pos.z + fz * off ], [ pos.x - fx * off, pos.z - fz * off ] ] } );

		}

		for ( let i = 0; i < bodies.length; i ++ ) for ( let j = i + 1; j < bodies.length; j ++ ) {

			const A = bodies[ i ], B = bodies[ j ];
			for ( const ca of A.c ) for ( const cb of B.c ) {

				const dx = cb[ 0 ] - ca[ 0 ], dz = cb[ 1 ] - ca[ 1 ];
				const d = Math.hypot( dx, dz ), min = A.rad + B.rad;
				if ( d >= min || d < 1e-4 ) continue;
				const nx = dx / d, nz = dz / d, pen = min - d;
				const wa = B.m / ( A.m + B.m ), wb = A.m / ( A.m + B.m );
				this._push( A, - nx * pen * wa, - nz * pen * wa );
				this._push( B, nx * pen * wb, nz * pen * wb );
				// exchange the closing speed (a soft, glancing hit)
				const va = A.isP ? b.velocity : A.r.vel, vb = B.isP ? b.velocity : B.r.vel;
				const vrel = ( vb.x - va.x ) * nx + ( vb.z - va.z ) * nz;
				if ( vrel < 0 ) {

					const J = - 1.3 * vrel / ( 1 / A.m + 1 / B.m );
					this._impulse( A, - nx * J / A.m, - nz * J / A.m );
					this._impulse( B, nx * J / B.m, nz * J / B.m );
					if ( ( A.isP || B.isP ) && - vrel > 2 ) {

						if ( this.app.audio ) this.app.audio.hullSlap( Math.min( 1, - vrel / 8 ) );
						this.cam.kick( Math.min( 0.6, - vrel / 12 ) );

					}

				}

			}

		}

		// the player against the marks: a bump and some speed lost
		const P = bodies.find( ( x ) => x.isP );
		if ( P ) for ( const g of race.path.gates ) {

			if ( Math.abs( g.x - b.position.x ) > 40 || Math.abs( g.z - b.position.z ) > 40 ) continue;
			for ( const m of [ g.left, g.right ] ) for ( const c of P.c ) {

				const dx = c[ 0 ] - m.x, dz = c[ 1 ] - m.z, d = Math.hypot( dx, dz ), min = P.rad + 0.6;
				if ( d >= min || d < 1e-4 ) continue;
				const nx = dx / d, nz = dz / d;
				this._push( P, nx * ( min - d ), nz * ( min - d ) );
				const vn = b.velocity.x * nx + b.velocity.z * nz;
				if ( vn < 0 ) {

					b.velocity.x -= nx * vn * 1.4;
					b.velocity.z -= nz * vn * 1.4;
					b.velocity.multiplyScalar( 0.9 );
					if ( this.app.audio ) this.app.audio.hullSlap( 0.5 );

				}

			}

		}

	}

	_push( body, dx, dz ) {

		if ( body.isP ) {

			this.app.boatCtl.position.x += dx;
			this.app.boatCtl.position.z += dz;

		} else {

			body.r.pos.x += dx;
			body.r.pos.z += dz;

		}

	}

	_impulse( body, dvx, dvz ) {

		if ( body.isP ) {

			this.app.boatCtl.velocity.x += dvx;
			this.app.boatCtl.velocity.z += dvz;

		} else {

			const r = body.r;
			// the AI: the part along its heading changes its speed, the sideways part shoves it over
			const fx = Math.sin( r.yaw ), fz = Math.cos( r.yaw );
			r.u = Math.max( 0, r.u + dvx * fx + dvz * fz );
			r.pos.x += ( dvx - ( dvx * fx + dvz * fz ) * fx ) * 0.05;
			r.pos.z += ( dvz - ( dvx * fx + dvz * fz ) * fz ) * 0.05;
			r.yawRate += ( dvx * fz - dvz * fx ) * 0.02;

		}

	}

	// ---------------------------------------------------------------- online racing (Net.js)

	// the craft you'd race in a room of class cls: your selected one if it's of the class, else your first
	netCraftFor( cls ) {

		const st = this.state;
		if ( VEHICLES[ st.selected ] && VEHICLES[ st.selected ].class === cls && st.owns( st.selected ) ) return st.selected;
		return Object.keys( st.garage ).find( ( v ) => VEHICLES[ v ] && VEHICLES[ v ].class === cls ) || null;

	}

	netHello( id ) {

		const st = this.state;
		return { name: st.name, number: st.number, cls: VEHICLES[ id ].class, craft: id, livery: st.craft( id ).livery };

	}

	// join room `code` (of class cls): resolves in its lobby
	async netJoin( code, cls ) {

		this.netLeave();
		const id = this.netCraftFor( cls );
		if ( ! id ) throw new Error( `You need a ${ CLASSES[ cls ] ? CLASSES[ cls ].name : cls } craft for this room. The dealership has them.` );
		const net = new NetRoom( code );
		await net.connect( this.netHello( id ) );
		this.net = net;
		net.on( ( m ) => this.onNet( net, m ) );
		if ( this.state.selected !== id ) this.state.select( id );
		if ( id !== this._craftId || this._preview ) this.setPlayerCraft( id, { place: true } );
		return net;

	}

	// race another of your craft (of the room's class) in this room
	netSetCraft( id ) {

		if ( ! this.net || ! this.state.owns( id ) ) return;
		this.state.select( id );
		this.net.send( { t: 'craft', cls: VEHICLES[ id ].class, craft: id, livery: this.state.craft( id ).livery, number: this.state.number } );
		this.setPlayerCraft( id, { place: true } );

	}

	netLeave() {

		const n = this.net;
		this.net = null;
		if ( n ) n.close();
		if ( this.race && this.race.net && ! this.race.results ) this.endRace();

	}

	onNet( net, m ) {

		if ( net !== this.net ) return;
		const race = this.race && this.race.net ? this.race : null;
		const who = ( id ) => race && race.racers.find( ( r ) => r.netId === id );
		switch ( m.t ) {

			case 'start':
				this.startNet( m );
				break;
			case 'st': {

				const r = who( m.id );
				if ( r ) r.netPush( m );
				break;

			}

			case 'finish': {

				const r = who( m.id );
				if ( r && ! r.finished ) {

					r.finished = true;
					r.finishTime = m.time;
					r.penalty = m.penalty || 0;
					if ( this.hud && ! this.player.finished ) this.toast( `${ r.name } finished · ${ fmt( m.time + r.penalty ) }`, 2200 );

				}

				break;

			}

			case 'left': {

				const r = who( m.id );
				if ( r && ! r.finished ) {

					r.gone = true;
					r.hide();
					this.toast( `${ r.name } left the race`, 2200 );

				}

				break;

			}

			case 'results':
				if ( race && race.netSeq === m.seq ) this.finishNetRace( race, m );
				break;
			case 'closed':
				this.net = null;
				this.toast( 'Lost the connection to the room', 3500 );
				if ( race && ! race.results ) this.finishNetRace( race, null );
				else if ( this.menu && this.menu.screen === 'netlobby' ) this.menu.show( 'online' );
				return;
			case 'error':
				this.toast( m.msg, 3500 );
				break;

		}

		if ( this.menu && this.menu.screen === 'netlobby' && ( m.t === 'room' || m.t === 'results' ) ) this.menu.show( 'netlobby' );

	}

	// the host started a race: the course, the grid (the server's order), the others' craft
	async startNet( m ) {

		const net = this.net;
		if ( ! net ) return;
		const st = this.state, S = m.settings || {}, track = TRACKS[ S.track ];
		const me = m.racers.findIndex( ( r ) => r.id === net.you );
		if ( ! track || me < 0 ) return; // (joined after the start: the next race)
		const id = this.netCraftFor( m.cls );
		if ( ! id ) return;
		this.homeOpen = null;
		this.endRace();
		this.paused = false;
		if ( this.menu ) this.menu.loading( true, `Heading to ${ track.name }…` );
		await this.setPlayerCraft( id );
		this.conditions( track.sea, track.time );
		const path = new CoursePath( track, this.app.terrainData, { reverse: !! S.reverse } );
		this.course.show( path );
		const format = track.drag ? 'drag' : track.loop === false ? 'sprint' : 'circuit';
		const n = m.racers.length;
		const vidOf = ( r ) => VEHICLES[ r.craft ] && VEHICLES[ r.craft ].class === m.cls ? r.craft : ( CLASS_FIELD[ m.cls ] || [ id ] )[ 0 ];
		const L = Math.max( 3.3, ...m.racers.map( ( r ) => VEHICLES[ vidOf( r ) ].hull.L ), VEHICLES[ id ].hull.L );
		const grid = path.grid( n, Math.max( 9, L * 1.8 ), track.drag ? Math.max( 2, n ) : L > 7 ? 2 : 3 );
		const remotes = [];
		let k = 0;
		for ( const [ i, r ] of m.racers.entries() ) {

			if ( r.id === net.you || k >= this.ai.length ) continue;
			const ai = this.ai[ k ++ ];
			const vid = vidOf( r );
			const asset = await buildCraftAsset( vid );
			ai.setup( { id: vid, upgrades: defaultUpgrades(), livery: r.livery, name: r.name, number: r.number, skill: 0.5, asset } );
			this._fitMask( ai, asset );
			ai.place( grid[ i ], path );
			ai.netReset();
			ai.netId = r.id;
			ai.eliminated = false;
			ai.penalty = 0;
			remotes.push( ai );

		}

		for ( let j = k; j < this.ai.length; j ++ ) this.ai[ j ].hide();
		if ( this.net !== net ) {

			// left while it loaded
			this.endRace();
			if ( this.menu ) this.menu.loading( false );
			return;

		}

		// you on the grid
		const b = this.app.boatCtl, slot = grid[ me ];
		b.moored = false;
		b.driven = true;
		b.hold = true;
		b.place( slot.x, slot.z, slot.yaw );
		b.berth = { position: new Vector3( slot.x, 0, slot.z ), heading: slot.yaw };
		const p = this.player;
		Object.assign( p, { name: st.name || 'You', number: st.number, finished: false, finishTime: null, penalty: 0, lapTimes: [], lap: 0, nextGate: 1, gateLap: 0, lastGate: 0, wrongT: 0, missed: 0, misses: [], eliminated: false, elimPlace: 0, fuel: null, cond: 1, pits: 0, inPit: false, pitForgive: false, lastStop: 0 } );
		const pr = path.project( slot.x, slot.z );
		p.s = path.loop && pr.s > path.length / 2 ? pr.s - path.length : pr.s;
		p.progress = p.s;
		const laps = ! path.loop ? 1 : ( S.laps || track.laps );
		this.race = {
			ev: { id: 'online', name: 'Online race', track: S.track, class: m.cls, laps, prizes: [], reverse: !! S.reverse },
			net: true, netSeq: m.seq, startAt: m.startAt, youId: net.you, clockOff: net.offset, sendT: 0,
			path, track, format, laps, phase: 'intro', t: 0, time: 0, lapStart: 0,
			racers: [ p, ...remotes ], results: null, quick: true, grid, finishAt: null, elimRound: 0, targets: null, endurance: null,
		};
		this.audio.setAI( remotes );
		this.mode = 'race';
		if ( this.menu ) {

			this.menu.loading( false );
			this.menu.hide();

		}

		if ( this.hud ) {

			this.hud.startRace( this.race );
			this.hud.flash( 'ONLINE RACE', 3200, 'lap', `${ n } racer${ n === 1 ? '' : 's' } · ${ track.name }${ S.reverse ? ' · reverse' : '' } · ${ laps } lap${ laps === 1 ? '' : 's' }` );

		}

		const head = path.at( 30 );
		this._fly = {
			a: new Vector3( head.x + head.nx * 25, 9, head.z + head.nz * 25 ),
			b: new Vector3( slot.x - Math.sin( slot.yaw ) * 14, 3.2, slot.z - Math.cos( slot.yaw ) * 14 ),
			look: new Vector3( slot.x, 0.8, slot.z ),
		};
		this.nitro = craftStats( id, st.craft( id ).upgrades ).bottle;
		this.trimLevel = 0;
		b.trimTarget = 0;
		this.cam.init = false;
		this.app.input.requestLock && this.app.input.requestLock();

	}

	_fitMask( r, asset ) {

		if ( ! r.mask || ! asset.hullVolume ) return;
		r.mask.mesh.geometry = asset.hullVolume;
		asset.hullVolume.computeBoundingBox();
		asset.hullVolume.computeBoundingSphere();
		r.mask.box = asset.hullVolume.boundingBox.clone().expandByScalar( 0.05 );
		r.mask.sphere = asset.hullVolume.boundingSphere;

	}

	// online: the flyover, the lights and the start on the server's clock, the same moment on every screen
	netPhases( race ) {

		const b = this.app.boatCtl;
		if ( this.net ) race.clockOff = this.net.offset;
		const tt = ( Date.now() + race.clockOff - race.startAt ) / 1000;
		if ( race.phase === 'intro' ) {

			b.hold = true;
			race.t = tt + 6.2; // (the flyover's 3.2 s end as the lights come on)
			if ( tt >= - 3 ) {

				race.phase = 'countdown';
				this._lights = 4;

			}

		}

		if ( race.phase === 'countdown' ) {

			b.hold = true;
			const left = Math.ceil( - tt );
			if ( left !== this._lights && left >= 1 && left <= 3 ) {

				this._lights = left;
				this.audio.countdown( left );
				if ( this.hud ) this.hud.flash( String( left ), 900, 'count' );

			}

			if ( tt >= 0 ) {

				race.phase = 'go';
				race.lapStart = 0;
				this.audio.countdown( 0 );
				if ( this.hud ) this.hud.flash( 'GO!', 1100, 'go' );

			}

		}

		if ( race.phase === 'go' || race.phase === 'done' ) {

			race.time = Math.max( race.time, tt );
			b.hold = false;

		}

	}

	// where you are, NET_HZ times a second, for the others' screens
	netSend( race, dt ) {

		if ( ! this.net || ( race.phase !== 'go' && race.phase !== 'done' ) ) return;
		race.sendT -= dt;
		if ( race.sendT > 0 ) return;
		race.sendT = 1 / NET_HZ;
		const b = this.app.boatCtl, p = this.player, r2 = ( v, k = 100 ) => Math.round( v * k ) / k;
		this.net.send( {
			t: 'st', rt: r2( race.time, 1000 ), x: r2( b.position.x ), z: r2( b.position.z ), yaw: r2( b.getYaw(), 1000 ), u: r2( Math.max( 0, b.forwardSpeed ) ),
			thr: r2( b.hold ? 0 : b.throttle ), str: r2( ( this.ctl && this.ctl.steer ) || 0 ), rpm: r2( b.rpm || 0.15 ), prog: r2( p.progress, 10 ), lap: p.gateLap, boost: b.boost > 0 ? 1 : 0,
		} );

	}

	// the results of an online race: the server's order (or, the connection lost, the order here)
	finishNetRace( race, res ) {

		if ( race.results ) return;
		const p = this.player, st = this.state;
		let order;
		if ( res ) {

			order = res.order.map( ( o ) => ( {
				name: o.id === race.youId ? ( st.name || 'You' ) : o.name, number: o.number, craft: o.craft, time: o.time, penalty: o.penalty || 0,
				best: o.best, dnf: o.dnf, gone: o.gone, isPlayer: o.id === race.youId,
			} ) );

		} else {

			const cur = ( race.order || race.racers ).filter( ( r ) => r.isPlayer || ( r.active && r.remote ) );
			order = cur.map( ( r ) => ( {
				name: r.isPlayer ? ( st.name || 'You' ) : r.name, number: r.number, craft: r.isPlayer ? this._craftId : r.id,
				time: r.finished ? r.finishTime : null, penalty: r.penalty || 0, best: null, dnf: ! r.finished, isPlayer: !! r.isPlayer,
			} ) );

		}

		const field = res ? res.field : order.length;
		const mine = order.findIndex( ( o ) => o.isPlayer );
		const place = mine + 1;
		const dnf = mine < 0 || order[ mine ].dnf;
		const prize = res && ! dnf ? netPrize( race.ev.class, place, field ) : 0;
		st.recordNetRace( { place, field, prize, dnf } );
		race.results = {
			net: true, order, place, field, prize, dnf, lost: ! res, track: race.track.name, laps: race.laps,
			bestLap: p.lapTimes.length ? Math.min( ...p.lapTimes ) : null, time: p.finished ? p.finishTime + p.penalty : null,
		};
		race.phase = 'done';
		this.paused = false;
		if ( this.menu ) this.menu.show( 'netresults', race.results );
		if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();
		// (earnings count on the online leaderboard)
		if ( prize && this.board.joined ) this.board.submit().catch( () => {} );

	}

	// leave an online race for the room's lobby (counted as not finishing)
	netRetire() {

		if ( this.net ) this.net.send( { t: 'retire' } );
		this.toMenu();
		if ( this.menu ) this.menu.show( this.net ? 'netlobby' : 'online' );

	}

	// after an online race's results: back to the room's lobby (or the online menu if the room's gone)
	netBackToRoom() {

		this.toMenu();
		if ( this.menu ) this.menu.show( this.net ? 'netlobby' : 'online' );

	}

	// the camera, after the physics (App calls this instead of the walker's camera)
	updateCamera( dt ) {

		const app = this.app, b = app.boatCtl;
		const wh = app.cameraWaterHeight ?? 0;
		if ( this.mode === 'menu' || this.homeOpen || ( this.paused && this.mode === 'race' && this.menu && this.menu.screen === 'results' ) ) {

			const size = b.lines ? b.lines.length : 3.3;
			this.cam.orbit( dt, b.position, size );
			return;

		}

		if ( this.race && this.race.phase === 'intro' && this._fly ) {

			this.cam.flyby( dt, Math.min( 1, this.race.t / 3.2 ), this._fly.a, this._fly.b, this._fly.look );
			return;

		}

		if ( this.race && this.race.results ) {

			const size = b.lines ? b.lines.length : 3.3;
			this.cam.orbit( dt, b.position, size, { speed: 0.25 } );
			return;

		}

		const look = app.input.consumeLook ? app.input.consumeLook() : null;
		this.cam.update( dt, b, { lookBack: this.ctl && this.ctl.lookBack, look: app.input.locked !== false ? look : null, waterH: wh } );

	}

	toast( text, ms = 2200 ) {

		if ( this.app.ui && this.app.ui.ui ) this.app.ui.ui.toast( text, ms );

	}

	// ---- what the HUD reads
	get speedMph() {

		return Math.max( 0, this.app.boatCtl.forwardSpeed ) / MPH;

	}

}

// an online race's prize: a share of the class's typical winner's purse, by place and by how many raced
// (cash only; nothing for racing alone)
export function netPrize( cls, place, field ) {

	if ( field < 2 || place < 1 || place > field ) return 0;
	const firsts = EVENTS.filter( ( e ) => e.class === cls ).map( ( e ) => e.prizes[ 0 ] ).sort( ( a, b ) => a - b );
	const base = firsts.length ? firsts[ Math.floor( firsts.length / 2 ) ] * 0.5 : 2000;
	const share = ( field - place ) / ( field - 1 );
	const size = Math.min( 1, 0.4 + 0.15 * ( field - 1 ) );
	return Math.round( base * share * size / 50 ) * 50;

}

export function fmt( t ) {

	if ( ! Number.isFinite( t ) ) return '--:--.--';
	const m = Math.floor( t / 60 ), s = t - m * 60;
	return `${ m }:${ s < 10 ? '0' : '' }${ s.toFixed( 2 ) }`;

}

export function ordinal( n ) {

	const s = [ 'th', 'st', 'nd', 'rd' ], v = n % 100;
	return n + ( s[ ( v - 20 ) % 10 ] || s[ v ] || s[ 0 ] );

}

void EVENTS; void wrapA; void _w; void _a; void _b;
