import { VEHICLES } from './Vehicles.js';

// Performance parts, fitted per vehicle (each craft in your garage has its own). Levels 0 = stock.
//
//   engine      power (hp x)                       the top speed goes with the cube root of the power
//   turbo       more power once it spools: boost    a turbo builds boost with the exhaust flow after a lag
//               builds after a lag (the physics)    and dumps it through a blow-off valve when you lift;
//                                                   not for a gas turbine
//   propulsion  impeller / prop: launch thrust and  a stainless impeller, a race-pitch prop, a ported pump
//               a little efficiency
//   hull        weight, drag, grip                  ride plate and sponsons on a ski; strakes, pad and weight
//                                                   on a boat
//   steering    the turn rate and response           a race nozzle / a hydraulic steering kit
//   nitrous     a boost you fire with Shift          bottles: how long it lasts per lap
//
// Costs scale with the vehicle's price (a stage-2 tune on a hydroplane is not a jet-ski price).

export const UPGRADES = {
	engine: {
		name: 'Engine', icon: 'engine',
		levels: [
			{ label: 'Stock', power: 1 },
			{ label: 'Stage 1: ECU flash + intake', power: 1.12, cost: 0.08 },
			{ label: 'Stage 2: exhaust, cams, big-bore', power: 1.27, cost: 0.17 },
			{ label: 'Stage 3: forged internals, race cams', power: 1.46, cost: 0.32 },
			{ label: 'Stage 4: blueprinted race block', power: 1.7, cost: 0.55 },
		],
	},
	turbo: {
		name: 'Turbo', icon: 'turbo',
		// power: at full boost; lag: seconds to build it (a big single is slow, twins are quick)
		levels: [
			{ label: 'None', power: 1, lag: 0 },
			{ label: 'Street turbo kit', power: 1.1, lag: 0.9, cost: 0.07 },
			{ label: 'Big single race turbo', power: 1.21, lag: 1.25, cost: 0.15 },
			{ label: 'Twin turbos', power: 1.3, lag: 0.7, cost: 0.27 },
		],
	},
	propulsion: {
		name: 'Propulsion', icon: 'prop',
		levels: [
			{ label: 'Stock', launch: 1, eff: 1 },
			{ label: 'Stainless impeller / prop', launch: 1.08, eff: 1.03, cost: 0.05 },
			{ label: 'Race-pitch impeller / cleaver prop', launch: 1.16, eff: 1.06, cost: 0.11 },
			{ label: 'Ported pump / 5-blade surface prop', launch: 1.26, eff: 1.1, cost: 0.2 },
		],
	},
	hull: {
		name: 'Hull & Handling', icon: 'hull',
		levels: [
			{ label: 'Stock', mass: 1, drag: 1, grip: 1 },
			{ label: 'Race ride plate & sponsons', mass: 0.98, drag: 1.03, grip: 1.08, cost: 0.06 },
			{ label: 'Lightweight carbon panels', mass: 0.92, drag: 1.06, grip: 1.12, cost: 0.14 },
			{ label: 'Full race hull package', mass: 0.86, drag: 1.1, grip: 1.2, cost: 0.26 },
		],
	},
	steering: {
		name: 'Steering', icon: 'wheel',
		levels: [
			{ label: 'Stock', steer: 1 },
			{ label: 'Quick-ratio steering', steer: 1.08, cost: 0.04 },
			{ label: 'Race nozzle / hydraulic kit', steer: 1.16, cost: 0.09 },
		],
	},
	nitrous: {
		name: 'Nitrous', icon: 'boost',
		levels: [
			{ label: 'None', bottle: 0, boost: 0 },
			{ label: 'Single-bottle kit', bottle: 3.5, boost: 0.3, cost: 0.07 },
			{ label: 'Twin bottles', bottle: 6, boost: 0.35, cost: 0.15 },
			{ label: 'Race purge system', bottle: 8.5, boost: 0.42, cost: 0.26 },
		],
	},
};

export const UPGRADE_ORDER = [ 'engine', 'turbo', 'propulsion', 'hull', 'steering', 'nitrous' ];

export function defaultUpgrades() {

	return { engine: 0, turbo: 0, propulsion: 0, hull: 0, steering: 0, nitrous: 0 };

}

// can vehicle `id` take upgrade line `key` (a gas turbine has no turbo to fit)
export function upgradeAllowed( id, key ) {

	const def = VEHICLES[ id ];
	return ! ( key === 'turbo' && def && def.sound && def.sound.kind === 'turbine' );

}

// price of level `lv` of `key` on vehicle `id` (rounded to a tidy number)
export function upgradeCost( id, key, lv ) {

	const def = VEHICLES[ id ];
	const L = UPGRADES[ key ].levels[ lv ];
	if ( ! L || ! L.cost ) return 0;
	const raw = Math.max( 400, def.price * L.cost );
	const step = raw > 100000 ? 5000 : raw > 10000 ? 500 : 50;
	return Math.round( raw / step ) * step;

}

// the numbers the physics uses for vehicle `id` with upgrades `u`
export function craftStats( id, u = defaultUpgrades() ) {

	const def = VEHICLES[ id ];
	const e = UPGRADES.engine.levels[ u.engine | 0 ] || UPGRADES.engine.levels[ 0 ];
	const p = UPGRADES.propulsion.levels[ u.propulsion | 0 ] || UPGRADES.propulsion.levels[ 0 ];
	const h = UPGRADES.hull.levels[ u.hull | 0 ] || UPGRADES.hull.levels[ 0 ];
	const s = UPGRADES.steering.levels[ u.steering | 0 ] || UPGRADES.steering.levels[ 0 ];
	const n = UPGRADES.nitrous.levels[ u.nitrous | 0 ] || UPGRADES.nitrous.levels[ 0 ];
	const tl = upgradeAllowed( id, 'turbo' ) ? u.turbo | 0 : 0;
	const t = UPGRADES.turbo.levels[ tl ] || UPGRADES.turbo.levels[ 0 ];
	// the rider / crew stay; the hull package takes weight off the boat
	const crew = def.type === 'boat' ? 90 * ( def.crew || 1 ) : 85;
	const mass = ( def.mass - crew ) * h.mass + crew;
	// effective power at the water (the drag is calibrated against the stock figure: see CraftController)
	const stockPower = def.hp * 745.7 * 0.5;
	// (with the turbo at full boost: the physics takes it away while the boost builds)
	const power = stockPower * e.power * t.power * p.eff;
	// the drag is calibrated with the stock mass, power and top speed; mass and drag changes act on it
	const dragMul = h.drag * Math.pow( def.mass / mass, 0.35 );
	return {
		mass, power, stockPower,
		launch: def.launch * p.launch * Math.sqrt( e.power ) * ( def.mass / mass ),
		dragMul, gripMul: h.grip, steerMul: s.steer,
		boostMul: n.boost, bottle: n.bottle,
		turbo: { lv: tl, power: t.power, lag: t.lag },
		// estimated top speed (mph) on flat water, for the shop's stat bars
		topMph: def.topSpeed * Math.cbrt( e.power * t.power * p.eff * dragMul ),
	};

}

// 0..1 stat bars for the dealership / garage
export function statBars( id, u ) {

	const def = VEHICLES[ id ];
	const st = craftStats( id, u );
	const accel = st.launch * 9.81; // m/s^2 off the line
	return {
		speed: Math.min( 1, st.topMph / 180 ),
		accel: Math.min( 1, accel / 10 ),
		handling: Math.min( 1, ( ( def.turn && def.turn.g ) || ( def.type === 'boat' ? 0.8 : def.standUp ? 1.6 : 1.35 ) ) * st.gripMul * st.steerMul / 1.9 ),
		boost: Math.min( 1, st.bottle / 8.5 ),
		topMph: st.topMph,
	};

}
