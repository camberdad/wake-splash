// Parametric planing-hull lines for Wake Splash's race craft.
//
// One description of the hull drives everything that has to agree about its shape:
//   * the visible hull (CraftBuilder lofts sections of these lines)
//   * the buoyancy samples and the waterline the physics floats it on (CraftController)
//   * the hull footprint of the interactive wake (WakeSim.setHull) and the spray contacts (BoatSpray)
//
// Boat frame as everywhere in the engine: +Z forward, +Y up, +X port; y = 0 is the waterline the
// craft floats at, at rest, with its full load (rider and fuel). The lines are drawn in "design"
// coordinates, then shifted down by the sinkage solved from the mass (solveFlotation), so a heavy
// boat sits deeper on the same hull, as it would.
//
// Hull form, per station t (0 transom .. 1 stem):
//   keel (0, keelY)  --V bottom with lift strakes-->  chine (chineX, chineY)  --lip-->  topsides with
//   flare  -->  sheer (sheerX, sheerY)
// The interface that WakeSim / BoatSpray / LocalLights read (HullLines in the original game) is kept:
// zAft, zBow, wlStart, wlEnd, halfBeamAt( z ), sheerX( t ), sheerY( t ), tAtSheerZ( z ), bottomAt( x, z ),
// draftAt( z ), deckY, shell, centerOfBuoyancy, centerOfFlotationZ, buildHullSamples().

const RHO = 1025;
const DEG = Math.PI / 180;
const clamp = ( v, a, b ) => Math.max( a, Math.min( b, v ) );
const smooth = ( a, b, x ) => {

	const t = clamp( ( x - a ) / ( b - a ), 0, 1 );
	return t * t * ( 3 - 2 * t );

};
const mix = ( a, b, t ) => a + ( b - a ) * t;

export const HULL_DEFAULTS = {
	L: 3.3, // length overall (m)
	B: 1.22, // max beam at the sheer (m)
	tMax: 0.42, // station of max beam
	transomFrac: 0.86, // sheer half-beam at the transom / max
	bowPow: 2.1, // plan-view bow fullness (bigger = fuller shoulders)
	bowRound: 1.5,
	sheerY0: 0.36, // sheer height at the transom (design, above the keel datum at y = 0 ... see keelY)
	sheerYm: 0.40, // sheer height amidships
	sheerY1: 0.66, // sheer height at the stem
	keelY: - 0.28, // keel depth aft (design)
	rocker0: 0.5, // station where the keel starts to rise toward the forefoot
	stemY: 0.42, // where the stem meets the sheer line (keel rises to this at t = 1)
	rockerPow: 1.9,
	deadrise0: 22, // deadrise at the transom (deg)
	deadrise1: 38, // deadrise forward (deg)
	chineFrac0: 0.84, // chine half-beam / sheer half-beam at the transom
	chineFrac1: 0.55, // ... forward
	chineLip: 0.03, // width of the reversed chine flat (m)
	flare: 1.7, // topside flare (1 = straight)
	strakes: 2, // lift strakes per side
	tunnel: 0, // catamaran: half-width of the tunnel between the sponsons (m), 0 = mono hull
	pad: 0, // half-width of a flat pad at the keel (bass boats, m)
	stepT: [], // stepped bottom: stations of the steps
	stepH: 0.03,
	sternRound: 0, // stations over which the transom's corners round off in plan (skis: rounded, boats: square)
	crease: 0, // an outward step moulded along the topsides at mid height (m), breaking up a tall flat side
	shell: 0.012,
};

export class CraftLines {

	constructor( params = {} ) {

		const p = this.p = { ...HULL_DEFAULTS, ...params };
		this.length = p.L;
		this.zAft = - p.L / 2;
		this.zBow = p.L / 2;
		this.shell = p.shell;
		this.yOff = 0; // design -> boat frame (set by solveFlotation)

	}

	// ---------------------------------------------------------------- design-frame functions (t: 0 aft .. 1 bow)

	zAt( t ) {

		return this.zAft + t * this.p.L;

	}

	tAtSheerZ( z ) {

		return clamp( ( z - this.zAft ) / this.p.L, 0, 1 );

	}

	plan( t ) {

		const p = this.p;
		if ( t <= p.tMax ) {

			const s = t / p.tMax;
			let f = mix( p.transomFrac, 1, Math.sin( s * Math.PI / 2 ) ** 0.8 );
			// rounded transom corners
			if ( p.sternRound > 0 && t < p.sternRound ) {

				const k = 1 - t / p.sternRound;
				f *= 0.82 + 0.18 * Math.sqrt( Math.max( 0, 1 - k * k ) );

			}

			return f;

		}

		const s = ( t - p.tMax ) / ( 1 - p.tMax );
		return Math.pow( Math.max( 0, 1 - Math.pow( s, p.bowPow ) ), 1 / p.bowRound );

	}

	_sheerXd( t ) {

		return this.p.B / 2 * this.plan( t );

	}

	_sheerYd( t ) {

		const p = this.p;
		const aft = mix( p.sheerY0, p.sheerYm, smooth( 0, 0.45, t ) );
		return mix( aft, p.sheerY1, smooth( 0.4, 1.0, t ) ** 1.6 );

	}

	_keelYd( t ) {

		const p = this.p;
		if ( t <= p.rocker0 ) return p.keelY;
		const s = ( t - p.rocker0 ) / ( 1 - p.rocker0 );
		return mix( p.keelY, p.stemY, Math.pow( s, p.rockerPow ) );

	}

	_deadrise( t ) {

		const p = this.p;
		return mix( p.deadrise0, p.deadrise1, smooth( 0.2, 0.95, t ) ) * DEG;

	}

	_chineXd( t ) {

		const p = this.p;
		const f = mix( p.chineFrac0, p.chineFrac1, smooth( 0.3, 1.0, t ) );
		// the chine runs into the stem a little before the sheer does
		return this._sheerXd( t ) * f * ( 1 - smooth( 0.9, 1.0, t ) );

	}

	_chineYd( t ) {

		const xk = this.p.tunnel > 0 ? this.p.tunnel : this.p.pad;
		const yk = this._keelYd( t );
		const xc = this._chineXd( t );
		// the chine never rises above the sheer, and runs into the stem
		const y = yk + Math.max( 0, xc - xk ) * Math.tan( this._deadrise( t ) );
		return Math.min( y, this._sheerYd( t ) - 0.04 );

	}

	// a point on the V bottom: u = 0 at the keel (or the pad / tunnel edge) .. 1 at the chine
	_bottomPoint( t, u, out ) {

		const p = this.p;
		const x0 = p.tunnel > 0 ? p.tunnel : p.pad;
		const xc = Math.max( x0, this._chineXd( t ) ), yk = this._keelYd( t ), yc = this._chineYd( t );
		const x = x0 + ( xc - x0 ) * u;
		// a slightly convex V (the bottom bellies out a little between keel and chine)
		const y = yk + ( yc - yk ) * Math.pow( u, 0.9 );
		out[ 0 ] = x; out[ 1 ] = y;
		return out;

	}

	// a point on the topsides: s = 0 at the chine lip .. 1 at the sheer
	_topsidePoint( t, s, out ) {

		const p = this.p;
		const xc = this._chineXd( t ) + p.chineLip * ( 1 - smooth( 0.85, 1, t ) ), yc = this._chineYd( t ) + 0.01;
		const xs = this._sheerXd( t ), ys = this._sheerYd( t );
		out[ 0 ] = xc + ( xs - xc ) * ( 1 - Math.pow( 1 - s, p.flare ) );
		out[ 1 ] = yc + ( ys - yc ) * s;
		return out;

	}

	// The hull's half section at station t as strips of [x, y] points (design frame), from the keel
	// outward and up to the sheer: { bottom, lip, topsides } (strake creases are in the bottom strip)
	section( t, nBottom = 10, nTop = 8 ) {

		const p = this.p;
		const bottom = [];
		const tmp = [ 0, 0 ];
		// strakes: a small step outward and down at each, so the bottom shows the lift strakes
		const strakeU = [];
		for ( let i = 1; i <= p.strakes; i ++ ) strakeU.push( i / ( p.strakes + 1 ) );
		for ( let i = 0; i <= nBottom; i ++ ) {

			const u = i / nBottom;
			this._bottomPoint( t, u, tmp );
			bottom.push( [ tmp[ 0 ], tmp[ 1 ] ] );

		}

		// strakes: pull the nearest point out a little (a sharp ledge in the shading, not the outline)
		const strakeW = 0.012 * Math.min( 2.5, p.L / 3.3 ) * ( 1 - smooth( 0.85, 1, t ) );
		for ( const su of strakeU ) {

			const i = Math.round( su * nBottom );
			if ( i > 0 && i < nBottom ) {

				bottom[ i ][ 0 ] += strakeW;
				bottom[ i ][ 1 ] -= strakeW * 0.5;

			}

		}

		// stepped bottom: aft of each step the running surface sits a little higher (the step is the
		// vertical face that vents air under the hull)
		const step = this.stepOffset( t );
		if ( step ) for ( const b of bottom ) b[ 1 ] += step;

		this._bottomPoint( t, 1, tmp );
		tmp[ 1 ] += step;
		const lipOut = this._chineXd( t ) + p.chineLip * ( 1 - smooth( 0.85, 1, t ) );
		const lip = [ [ tmp[ 0 ], tmp[ 1 ] ], [ lipOut, tmp[ 1 ] - 0.004 ], [ lipOut, tmp[ 1 ] + 0.01 ] ];
		const top = [];
		for ( let i = 0; i <= nTop; i ++ ) {

			const sv = i / nTop;
			this._topsidePoint( t, sv, tmp );
			// the moulded crease: the side steps out a little above it (fading toward the bow)
			if ( p.crease > 0 ) tmp[ 0 ] += p.crease * smooth( 0.5, 0.58, sv ) * ( 1 - smooth( 0.75, 0.95, t ) );
			top.push( [ tmp[ 0 ], tmp[ 1 ] ] );

		}

		return { bottom, lip, topsides: top };

	}

	// how far the running surface is raised by the steps aft of t (m)
	stepOffset( t ) {

		const p = this.p;
		if ( ! p.stepT || ! p.stepT.length ) return 0;
		let k = 0;
		for ( const s of p.stepT ) k += smooth( s + 0.006, s - 0.006, t );
		return k * p.stepH;

	}

	// the lowest hull surface over (x, z), design frame (Infinity outside the hull)
	_lowerYd( x, z ) {

		const t = this.tAtSheerZ( z );
		if ( z < this.zAft || z > this.zBow ) return Infinity;
		const ax = Math.abs( x );
		const p = this.p;
		const x0 = p.tunnel > 0 ? p.tunnel : p.pad;
		const xc = this._chineXd( t ), xs = this._sheerXd( t );
		if ( p.tunnel > 0 && ax < x0 ) return this._sheerYd( t ) - 0.05; // the tunnel roof
		if ( ax <= x0 ) return this._keelYd( t );
		if ( ax <= xc ) {

			const u = ( ax - x0 ) / Math.max( 1e-6, xc - x0 );
			return this._keelYd( t ) + ( this._chineYd( t ) - this._keelYd( t ) ) * Math.pow( u, 0.9 );

		}

		if ( ax <= xs ) {

			// invert the flare curve: x = xc + (xs - xc)(1 - (1-s)^f)
			const k = ( ax - xc ) / Math.max( 1e-6, xs - xc );
			const s = 1 - Math.pow( Math.max( 0, 1 - k ), 1 / p.flare );
			return this._chineYd( t ) + ( this._sheerYd( t ) - this._chineYd( t ) ) * s;

		}

		return Infinity;

	}

	// ---------------------------------------------------------------- flotation

	// Sink the lines until they displace `mass` kg of sea water (all boat-frame outputs then have the
	// waterline at y = 0). Returns the design-frame waterline height.
	solveFlotation( mass ) {

		const vol = mass / RHO;
		const NX = 40, NZ = 120;
		const dz = this.p.L / NZ, B = this.p.B / 2, dx = 2 * B / NX;
		const lower = [];
		for ( let k = 0; k < NZ; k ++ ) for ( let i = 0; i < NX; i ++ ) {

			const z = this.zAft + ( k + 0.5 ) * dz, x = - B + ( i + 0.5 ) * dx;
			lower.push( this._lowerYd( x, z ) );

		}

		const V = ( w ) => {

			let s = 0;
			for ( const y of lower ) if ( y < w ) s += ( w - y );
			return s * dx * dz;

		};

		let lo = this.p.keelY - 0.5, hi = this.p.sheerYm + 1;
		for ( let it = 0; it < 50; it ++ ) {

			const m = ( lo + hi ) / 2;
			if ( V( m ) < vol ) lo = m; else hi = m;

		}

		const w = ( lo + hi ) / 2;
		this.yOff = - w;
		this.mass = mass;
		this.displacement = vol;
		this._buildWaterline();
		return w;

	}

	_buildWaterline() {

		// the hull's footprint on the waterline: where the keel / bottom crosses y = 0, and half-beams
		const N = 200;
		this._hb = new Float32Array( N + 1 );
		let start = null, end = null;
		for ( let i = 0; i <= N; i ++ ) {

			const t = i / N, z = this.zAt( t );
			const hb = this._halfBeamDesign( t, - this.yOff );
			this._hb[ i ] = hb;
			if ( hb > 0.005 ) {

				if ( start === null ) start = z;
				end = z;

			}

		}

		this.wlStart = start ?? this.zAft;
		this.wlEnd = end ?? this.zBow;
		// centre of buoyancy / flotation (z): the waterplane and the immersed volume
		let a = 0, az = 0, v = 0, vz = 0;
		const NX = 24;
		for ( let i = 0; i < N; i ++ ) {

			const t = ( i + 0.5 ) / N, z = this.zAt( t ), dz = this.p.L / N;
			const hb = this._hb[ i ];
			a += 2 * hb * dz;
			az += 2 * hb * dz * z;
			for ( let j = 0; j < NX; j ++ ) {

				const x = ( j + 0.5 ) / NX * this.p.B / 2;
				const d = - this.yOff - this._lowerYd( x, z );
				if ( d > 0 ) {

					const dv = d * dz * ( this.p.B / 2 / NX ) * 2;
					v += dv;
					vz += dv * z;

				}

			}

		}

		this.waterplaneArea = a;
		this.centerOfFlotationZ = a > 0 ? az / a : 0;
		this.canoeVolume = v;
		this.centerOfBuoyancy = { x: 0, y: - 0.1, z: v > 0 ? vz / v : 0 };

	}

	_halfBeamDesign( t, w ) {

		// widest |x| of the section at height w (design)
		const s = this.section( t, 16, 12 );
		const pts = [ ...s.bottom, ...s.lip, ...s.topsides ];
		let best = 0;
		for ( let i = 0; i < pts.length - 1; i ++ ) {

			const [ x0, y0 ] = pts[ i ], [ x1, y1 ] = pts[ i + 1 ];
			if ( ( y0 - w ) * ( y1 - w ) <= 0 && y0 !== y1 ) {

				const x = x0 + ( x1 - x0 ) * ( w - y0 ) / ( y1 - y0 );
				if ( x > best ) best = x;

			}

		}

		// a tunnel hull: the inner sponson faces don't count as beam, the outer ones do (fine as is)
		return best;

	}

	// ---------------------------------------------------------------- boat-frame interface (HullLines)

	halfBeamAt( z ) {

		if ( ! this._hb || z < this.zAft || z > this.zBow ) return 0;
		const f = this.tAtSheerZ( z ) * ( this._hb.length - 1 );
		const i = Math.floor( f ), k = f - i;
		return this._hb[ i ] * ( 1 - k ) + ( this._hb[ Math.min( i + 1, this._hb.length - 1 ) ] ) * k;

	}

	sheerX( t ) {

		return this._sheerXd( t );

	}

	sheerY( t ) {

		return this._sheerYd( t ) + this.yOff;

	}

	keelY( t ) {

		return this._keelYd( t ) + this.yOff;

	}

	chineX( t ) {

		return this._chineXd( t );

	}

	chineY( t ) {

		return this._chineYd( t ) + this.yOff;

	}

	// hull bottom height under (x, z) in the boat frame (NaN outside the hull's plan)
	bottomAt( x, z ) {

		const y = this._lowerYd( x, z );
		return Number.isFinite( y ) ? y + this.yOff : NaN;

	}

	draftAt( z ) {

		const y = this._lowerYd( 0, z );
		return Number.isFinite( y ) ? Math.max( 0, - ( y + this.yOff ) ) : 0;

	}

	get deckY() {

		return this.sheerY( 0.3 ) - 0.1;

	}

	// Buoyancy samples over the hull's plan: NZ stations x NX across. position.y = the hull bottom under
	// the sample (boat frame), area = its share of the plan. Sum( area * max( 0, -y ) ) * rho is the
	// mass the lines were floated with (solveFlotation), up to the grid's resolution.
	buildHullSamples( NZ = 8, NX = 5 ) {

		const out = [];
		const z0 = this.zAft + 0.02, z1 = this.wlEnd + ( this.zBow - this.wlEnd ) * 0.5;
		const dz = ( z1 - z0 ) / NZ;
		for ( let k = 0; k < NZ; k ++ ) {

			const z = z0 + ( k + 0.5 ) * dz;
			const t = this.tAtSheerZ( z );
			const half = Math.max( 0.05, this._sheerXd( t ) );
			const dx = 2 * half / NX;
			for ( let i = 0; i < NX; i ++ ) {

				const x = - half + ( i + 0.5 ) * dx;
				let y = this.bottomAt( x, z );
				if ( ! Number.isFinite( y ) ) y = this.sheerY( t ) - 0.05;
				out.push( { position: { x, y, z }, area: dx * dz, bottomY: y, top: this.sheerY( t ) } );

			}

		}

		// scale the areas so the samples float the hull exactly at y = 0 (the grid is coarse)
		let v = 0;
		for ( const s of out ) v += s.area * Math.max( 0, - s.position.y );
		const k = v > 1e-6 ? this.displacement / v : 1;
		for ( const s of out ) s.area *= k;
		return out;

	}

}
