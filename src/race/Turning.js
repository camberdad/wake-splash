// How tightly a craft turns, shared by the player's physics (CraftController calibrates its steering
// forces and its resistance to yaw from it), the AI and the time-trial targets.
//
// A side force at the stern against a yaw resistance that grows with the water speed settles at
//   yaw rate = A / ( u + u0 )
// which is turnR (rad/s) at rest and holds turnG (lateral g) at the craft's stock top speed.

const GRAV = 9.81, MPH = 0.44704;

export function turnModel( def, st ) {

	const turn = def.turn || ( def.type === 'boat' ? { g: 0.8, r: 0.8 } : def.standUp ? { g: 2.6, r: 2.8 } : { g: 2.2, r: 2.2 } );
	const g = turn.g * ( st.gripMul || 1 ), r = turn.r * ( st.steerMul || 1 );
	const ut = def.topSpeed * MPH;
	const a = g * GRAV;
	const u0 = a * ut / Math.max( 0.25 * r * ut, r * ut - a );
	const A = r * u0;
	return { g, r, ut, u0, A };

}

// the yaw rate (rad/s) it holds at speed u (m/s), full lock and full throttle
export function yawLimit( T, u ) {

	return T.A / ( Math.abs( u ) + T.u0 );

}

// the speed (m/s) at which it just holds a corner of curvature k (1/m), using `use` of its turning
export function cornerSpeed( T, k, use = 1 ) {

	k = Math.abs( k );
	if ( k < 1e-4 ) return 1e3;
	return ( - T.u0 + Math.sqrt( T.u0 * T.u0 + 4 * T.A * use / k ) ) / 2;

}
