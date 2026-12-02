// The race craft's engines: a recorded engine played as grains, under synthesised layers, shaped by the
// physics (rpm, load, the limiter, air, the pump's bite, landings) and, when fitted, a turbo.
//
// One voice's graph (all Web Audio):
//
//   recorded bed: grains (0.35-0.9 s slices from random places, equal-power crossfaded, so no two seconds
//     repeat) at three engine speeds, each anchor its own gain (the rpm crossfade) ----------------------.
//   sub chug: a narrow pulse at the firing rate -> low-pass (~3x the firing note) -> gain ---------------+
//   exhaust growl: two detuned saws + a half-order square + noise -> drive (gain, with the load) ->     |
//     WaveShaper (tanh) -> low-pass (cutoff with rpm and load, its resonance jittered) -> gain ---------+-> mix
//   whine: the jet pump's impeller / a supercharger / the lower unit's gears / a turbine's compressor --+
//   pump hiss: noise -> band-pass (air in the pump: airborne, or the intake ventilating over a crest) --'
//   mix -> burble (gain: a cam-speed LFO + slow random walks: the exhaust burbling into the water at idle)
//       -> limiter cut (gain: crisp fuel-cut dips at 12-20 Hz on the limiter) -> splash (high-shelf: the
//       top end dulls for a moment when the hull slams down) -> voice gain -> [HRTF panner, AI] -> out
//   turbo (when fitted): shaft whistle (two sines + band-passed hiss, with the boost) -> splash
//   blow-off valve (one-shots on a lift with boost up): a noise burst swept down + a whistle chirp -> splash
//   hull: low noise with the speed and the slams -> voice gain
//
// Engine speeds: the physics' rpm (0.12 idle .. 1 rated .. ~1.1 on the limiter) maps to each profile's
// idle .. redline; the firing rate is rpm / 60 x cylinders (two-stroke) or x cylinders / 2 (four-stroke).

export const AUDIO_BASE = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'audio/';

// the recorded sets (public/audio/eng_<set>_<n>.ogg, tools/audio/build-engine.mjs): idle, mid, high
export const ENGINE_SETS = [ 'ski2s', 'ski2b', 'ski4', 'outb', 'v8', 'diesel', 'turbine' ];

// per engine family: the recording, the engine (idle / redline rpm, cylinders, strokes) and the mix
//   bed, chug, growl, whine, noise, hiss   layer levels
//   detune      cents between the growl's two saws (the beat of a real engine's banks)
//   drive       the growl's waveshaper drive, cruising .. lugging (hard on it, low speed)
//   lp          the growl's low-pass, closed (idle, off load) .. open (flat out)
//   burble      the idle lope depth; lope: a lumpy cam (a cross-plane V8's burble)
//   rev         how much higher than recorded the bed is pitched at the rated rpm (0: as recorded; the
//               two-strokes' sources are a scooter and a dirt bike, which rev lower than a jet ski's twin)
//   grain       grain length range (s)
//   synth       the synthesised layers' level against the recording (measured renders: the recording
//               leads; the synth carries the firing and the load), vol the voice's level
export const PROFILES = {
	// a small two-stroke twin (the rec ski): raspy, buzzy, light
	ski2s: { set: 'ski2s', anchors: [ 0.12, 0.5, 0.88 ], rev: 0.6, idle: 1600, red: 7800, cyl: 2, stroke: 2,
		bed: 0.95, chug: 0.12, growl: 0.12, detune: 12, drive: [ 1.2, 3 ], lp: [ 900, 7000 ], q: 0.7, noise: 0.05, hiss: 0.1,
		whine: { type: 'impeller', g: 0.025 }, burble: 0.14, lope: 0, grain: [ 0.35, 0.8 ], synth: 0.45, vol: 0.75 },
	// a big-bore race two-stroke (the stand-up): crackling, higher revving
	ski2b: { set: 'ski2b', anchors: [ 0.12, 0.5, 0.9 ], rev: 0.35, idle: 1700, red: 8600, cyl: 2, stroke: 2,
		bed: 0.9, chug: 0.14, growl: 0.18, detune: 16, drive: [ 1.5, 4 ], lp: [ 1000, 8000 ], q: 0.9, noise: 0.07, hiss: 0.12,
		whine: { type: 'impeller', g: 0.025 }, burble: 0.16, lope: 0, grain: [ 0.3, 0.7 ], synth: 0.35, vol: 0.92 },
	// a supercharged four-stroke triple (the high-end skis): smoother, with the blower's whine
	ski4sc: { set: 'ski4', anchors: [ 0.12, 0.5, 0.9 ], idle: 1500, red: 8000, cyl: 3, stroke: 4,
		bed: 0.6, chug: 0.26, growl: 0.32, detune: 7, drive: [ 1.3, 3.2 ], lp: [ 600, 5200 ], q: 0.8, noise: 0.04, hiss: 0.12,
		whine: { type: 'supercharger', g: 0.12 }, burble: 0.14, lope: 0, grain: [ 0.3, 0.6 ], synth: 0.33, vol: 0.8 },
	// a V6 outboard: bubbling at idle through the prop hub, a smooth howl flat out
	outboard: { set: 'outb', anchors: [ 0.12, 0.5, 0.9 ], idle: 700, red: 6000, cyl: 6, stroke: 4,
		bed: 0.85, chug: 0.26, growl: 0.26, detune: 6, drive: [ 1.2, 3 ], lp: [ 400, 4000 ], q: 0.8, noise: 0.06, hiss: 0.08,
		whine: { type: 'gears', g: 0.012 }, burble: 0.24, lope: 0, grain: [ 0.4, 0.9 ], synth: 0.22, vol: 0.95 },
	// big-block V8s (the offshore boats): a deep, lumpy idle, a throaty roar under load
	v8: { set: 'v8', anchors: [ 0.12, 0.45, 0.85 ], idle: 750, red: 5600, cyl: 8, stroke: 4,
		bed: 0.7, chug: 0.45, growl: 0.48, detune: 5, drive: [ 1.8, 5 ], lp: [ 280, 3200 ], q: 1.0, noise: 0.07, hiss: 0.06,
		whine: null, burble: 0.3, lope: 0.22, grain: [ 0.35, 0.7 ], synth: 0.25, vol: 1.1 },
	// a gas turbine (the unlimited hydroplane): the compressor's scream over a roar
	turbine: { set: 'turbine', anchors: [ 0.12, 0.55, 0.95 ], idle: 0, red: 0, cyl: 0, stroke: 0,
		bed: 1.0, chug: 0, growl: 0.06, detune: 0, drive: [ 1, 1.5 ], lp: [ 1200, 7000 ], q: 0.6, noise: 0.16, hiss: 0.06,
		whine: { type: 'turbine', g: 0.08 }, burble: 0.02, lope: 0, grain: [ 0.6, 1.2 ], synth: 0.7, vol: 0.9 },
	// marine diesels (the classics): a slow knock and clatter, a deep drone under way
	diesel: { set: 'diesel', anchors: [ 0.12, 0.5, 0.9 ], idle: 600, red: 2600, cyl: 6, stroke: 4,
		bed: 0.85, chug: 0.5, growl: 0.32, detune: 4, drive: [ 2.2, 4 ], lp: [ 200, 1600 ], q: 0.9, noise: 0.1, hiss: 0.05,
		whine: { type: 'turbodiesel', g: 0.012 }, burble: 0.24, lope: 0, grain: [ 0.45, 1.0 ], synth: 0.23, vol: 1.04 },
};

// older names (saves and defs that still say 'pwc')
PROFILES.pwc = PROFILES.ski2s;

const clamp = ( x, a, b ) => Math.max( a, Math.min( b, x ) );
const sm = ( a, b, x ) => {

	const t = clamp( ( x - a ) / ( b - a ), 0, 1 );
	return t * t * ( 3 - 2 * t );

};

// equal-power grain edges
const XF = 32;
const RISE = Float32Array.from( { length: XF + 1 }, ( _, i ) => Math.sin( i / XF * Math.PI / 2 ) );
const FALL = Float32Array.from( { length: XF + 1 }, ( _, i ) => Math.cos( i / XF * Math.PI / 2 ) );

function tanhCurve( k ) {

	const n = 1024, c = new Float32Array( n );
	for ( let i = 0; i < n; i ++ ) {

		const x = i / ( n - 1 ) * 2 - 1;
		c[ i ] = Math.tanh( k * x ) / Math.tanh( k );

	}

	return c;

}

let _noise = null;
export function noiseBuffer( ctx ) {

	if ( _noise && _noise.sampleRate === ctx.sampleRate ) return _noise;
	const b = ctx.createBuffer( 1, ctx.sampleRate * 2, ctx.sampleRate );
	const d = b.getChannelData( 0 );
	let last = 0;
	for ( let i = 0; i < d.length; i ++ ) {

		// pinkish
		last = last * 0.92 + ( Math.random() * 2 - 1 ) * 0.08;
		d[ i ] = last * 3.2;

	}

	_noise = b;
	return b;

}

// white noise (the blow-off valve's air and the turbo's hiss live up where pink noise has little)
let _white = null;
function whiteBuffer( ctx ) {

	if ( _white && _white.sampleRate === ctx.sampleRate ) return _white;
	const b = ctx.createBuffer( 1, ctx.sampleRate * 2, ctx.sampleRate );
	const d = b.getChannelData( 0 );
	for ( let i = 0; i < d.length; i ++ ) d[ i ] = Math.random() * 2 - 1;
	_white = b;
	return b;

}

// a narrow pulse train (a combustion pulse per firing), as a Fourier series
const _pulse = new WeakMap();
function pulseWave( ctx, duty = 0.14 ) {

	if ( _pulse.has( ctx ) ) return _pulse.get( ctx );
	const N = 40, re = new Float32Array( N ), im = new Float32Array( N );
	for ( let n = 1; n < N; n ++ ) re[ n ] = 2 / ( n * Math.PI ) * Math.sin( n * Math.PI * duty ) * Math.exp( - n / 22 );
	const w = ctx.createPeriodicWave( re, im );
	_pulse.set( ctx, w );
	return w;

}

export class EngineVoice {

	// profile: a PROFILES entry; bank: the set's three AudioBuffers (or null: synthesised only until it loads)
	constructor( ctx, out, profile, { positional = false, pitch = 1, cyl = null, bank = null } = {} ) {

		this.ctx = ctx;
		this.p = { ...profile };
		if ( cyl ) this.p.cyl = cyl;
		const P = this.p;
		this.pitch = pitch;
		this.turbine = P.stroke === 0;
		this.dead = false;
		const g = ( v = 1 ) => {

			const n = ctx.createGain();
			n.gain.value = v;
			return n;

		};

		const filt = ( type, f, q = 0.7 ) => {

			const n = ctx.createBiquadFilter();
			n.type = type;
			n.frequency.value = f;
			n.Q.value = q;
			return n;

		};

		const noise = () => {

			const s = ctx.createBufferSource();
			s.buffer = noiseBuffer( ctx );
			s.loop = true;
			s.start( 0, Math.random() * 1.9 );
			this._srcs.push( s );
			return s;

		};

		const osc = ( type, f = 100 ) => {

			const o = ctx.createOscillator();
			o.type = type;
			o.frequency.value = f;
			o.start();
			this._srcs.push( o );
			return o;

		};

		this._srcs = [];
		// ---- the output chain
		this.gain = g( 0 );
		if ( positional ) {

			this.panner = ctx.createPanner();
			Object.assign( this.panner, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 10, maxDistance: 2000, rolloffFactor: 1.1 } );
			this.gain.connect( this.panner );
			this.panner.connect( out );

		} else this.gain.connect( out );

		this.splash = filt( 'highshelf', 2500 );
		this.splash.gain.value = 0;
		this.splash.connect( this.gain );
		this.cut = g( 1 );
		this.cut.connect( this.splash );
		this.am = g( 1 );
		this.am.connect( this.cut );
		this.mix = g( 1 );
		this.mix.connect( this.am );
		// the synthesised layers' bus
		this.syn = g( P.synth ?? 1 );
		this.syn.connect( this.mix );
		// burble: the cam-speed lope on the amplitude
		this.lfo = osc( 'sine', 6 );
		this.lfoD = g( 0 );
		this.lfo.connect( this.lfoD );
		this.lfoD.connect( this.am.gain );
		// ---- recorded bed
		this.bedG = g( P.bed );
		this.bedG.connect( this.mix );
		this.anchors = P.anchors.map( () => {

			const n = g( 0 );
			n.connect( this.bedG );
			return { g: n, grains: [], next: 0, w: 0 };

		} );
		this.bank = bank;
		// ---- sub chug
		if ( P.chug > 0 ) {

			this.chug = ctx.createOscillator();
			this.chug.setPeriodicWave( pulseWave( ctx ) );
			this.chug.start();
			this._srcs.push( this.chug );
			this.chugLP = filt( 'lowpass', 200, 0.6 );
			this.chugG = g( 0 );
			this.chug.connect( this.chugLP );
			this.chugLP.connect( this.chugG );
			this.chugG.connect( this.syn );

		}

		// ---- exhaust growl
		this.drive = g( 1 );
		this.shaper = ctx.createWaveShaper();
		this.shaper.curve = tanhCurve( 2.4 );
		this.shaper.oversample = '2x';
		this.growlLP = filt( 'lowpass', P.lp[ 0 ], P.q );
		this.growlG = g( 0 );
		this.drive.connect( this.shaper );
		this.shaper.connect( this.growlLP );
		this.growlLP.connect( this.growlG );
		this.growlG.connect( this.syn );
		if ( ! this.turbine ) {

			this.sawA = osc( 'sawtooth' );
			this.sawB = osc( 'sawtooth' );
			this.half = osc( 'square' );
			// (the half-order: a four-stroke's cam, the lumpy firing order; barely there on a two-stroke)
			const ga = g( 0.5 ), gb = g( 0.4 ), gh = g( P.stroke === 4 ? 0.22 : 0.05 );
			this.sawA.connect( ga ); ga.connect( this.drive );
			this.sawB.connect( gb ); gb.connect( this.drive );
			this.half.connect( gh ); gh.connect( this.drive );

		}

		// rasp in the growl: noise band-passed round the firing harmonics
		this.rasp = noise();
		this.raspBP = filt( 'bandpass', 1500, 1.1 );
		this.raspG = g( P.noise );
		this.rasp.connect( this.raspBP );
		this.raspBP.connect( this.raspG );
		this.raspG.connect( this.turbine ? this.syn : this.drive );
		// ---- whine
		if ( P.whine ) {

			this.wh1 = osc( this.turbine ? 'sine' : 'triangle' );
			this.wh2 = osc( 'sine' );
			this.whG = g( 0 );
			const w2 = g( 0.45 );
			this.wh1.connect( this.whG );
			this.wh2.connect( w2 ); w2.connect( this.whG );
			this.whG.connect( this.syn );

		}

		// ---- pump hiss (air in the pump)
		this.hiss = noise();
		this.hissBP = filt( 'bandpass', 3500, 0.8 );
		this.hissG = g( 0 );
		this.hiss.connect( this.hissBP );
		this.hissBP.connect( this.hissG );
		this.hissG.connect( this.syn );
		// ---- the hull on the water
		this.rum = noise();
		this.rumLP = filt( 'lowpass', 120, 0.7 );
		this.rumG = g( 0 );
		this.rum.connect( this.rumLP );
		this.rumLP.connect( this.rumG );
		this.rumG.connect( this.gain );
		// the turbo's nodes are built when one is fitted (_turboNodes)
		this.turboNodes = null;
		this._bov = null;
		// micro-modulation state: slow random walks
		this.w = [ 0, 0, 0, 0 ];
		this._t = 0;
		this._slamEnv = 0;
		this._cutNext = 0;
		this._lift = 1;

	}

	setBank( bank ) {

		this.bank = bank;

	}

	_turboNodes() {

		if ( this.turboNodes ) return this.turboNodes;
		const ctx = this.ctx;
		const T = { };
		T.g = ctx.createGain();
		T.g.gain.value = 0;
		T.g.connect( this.splash );
		T.o1 = ctx.createOscillator(); T.o1.type = 'sine'; T.o1.frequency.value = 2000; T.o1.start();
		T.o2 = ctx.createOscillator(); T.o2.type = 'sine'; T.o2.frequency.value = 3000; T.o2.start();
		const g2 = ctx.createGain(); g2.gain.value = 0.35;
		T.o1.connect( T.g );
		T.o2.connect( g2 ); g2.connect( T.g );
		T.n = ctx.createBufferSource(); T.n.buffer = whiteBuffer( ctx ); T.n.loop = true; T.n.start( 0, Math.random() * 1.9 );
		T.bp = ctx.createBiquadFilter(); T.bp.type = 'bandpass'; T.bp.Q.value = 7; T.bp.frequency.value = 2000;
		const ng = ctx.createGain(); ng.gain.value = 0.7;
		T.n.connect( T.bp ); T.bp.connect( ng ); ng.connect( T.g );
		this._srcs.push( T.o1, T.o2, T.n );
		this.turboNodes = T;
		return T;

	}

	// the blow-off valve: the boost dumped to the air as the throttle snaps shut (amt: the boost, 0..1)
	blowOff( amt, vol ) {

		if ( this.dead || amt < 0.15 ) return;
		const ctx = this.ctx, t = ctx.currentTime + 0.005;
		const a = Math.min( 1, amt ) * vol;
		const src = ctx.createBufferSource();
		src.buffer = whiteBuffer( ctx );
		const bp = ctx.createBiquadFilter();
		bp.type = 'bandpass';
		bp.Q.value = 0.9;
		bp.frequency.setValueAtTime( 3200, t );
		bp.frequency.exponentialRampToValueAtTime( 1100, t + 0.42 );
		const hp = ctx.createBiquadFilter();
		hp.type = 'highpass';
		hp.frequency.value = 450;
		const env = ctx.createGain();
		env.gain.setValueAtTime( 0, t );
		env.gain.linearRampToValueAtTime( 0.45 * a, t + 0.008 );
		env.gain.setTargetAtTime( 0.25 * a, t + 0.01, 0.04 );
		env.gain.setTargetAtTime( 0, t + 0.06, 0.1 + 0.08 * amt );
		src.connect( bp ); bp.connect( hp ); hp.connect( env ); env.connect( this.splash );
		src.start( t, Math.random() * 1.5 );
		src.stop( t + 1.1 );
		// the whistle collapsing as the shaft slows: a quick downward chirp
		const o = ctx.createOscillator();
		o.type = 'sine';
		o.frequency.setValueAtTime( 3600 * this.pitch, t );
		o.frequency.exponentialRampToValueAtTime( 1500 * this.pitch, t + 0.12 );
		const og = ctx.createGain();
		og.gain.setValueAtTime( 0, t );
		og.gain.linearRampToValueAtTime( 0.045 * a, t + 0.006 );
		og.gain.setTargetAtTime( 0, t + 0.02, 0.04 );
		o.connect( og ); og.connect( this.splash );
		o.start( t );
		o.stop( t + 0.4 );

	}

	// the recorded bed's grains: each anchor plays overlapping slices from random places (equal-power edges),
	// re-pitched every frame; scheduled a little ahead of the clock
	_grains( now, rates ) {

		const bank = this.bank;
		if ( ! bank ) return;
		const P = this.p, X = 0.045;
		this.anchors.forEach( ( A, i ) => {

			const buf = bank[ i ];
			A.grains = A.grains.filter( ( G ) => G.end > now );
			for ( const G of A.grains ) G.src.playbackRate.setTargetAtTime( rates[ i ] * G.j, now, 0.03 );
			if ( ! buf || A.w < 0.004 ) {

				if ( ! A.grains.length ) A.next = 0;
				return;

			}

			if ( A.next < now ) A.next = now + 0.01;
			while ( A.next < now + 0.12 ) {

				const t = A.next;
				const L = Math.min( buf.duration * 0.9, P.grain[ 0 ] + Math.random() * ( P.grain[ 1 ] - P.grain[ 0 ] ) );
				const src = this.ctx.createBufferSource();
				src.buffer = buf;
				src.loop = true;
				const j = 1 + ( Math.random() - 0.5 ) * 0.012; // each slice a hair off pitch
				src.playbackRate.value = rates[ i ] * j;
				const e = this.ctx.createGain();
				e.gain.value = 0;
				e.gain.setValueCurveAtTime( RISE, t, X );
				e.gain.setValueAtTime( 1, t + X + 0.001 );
				e.gain.setValueCurveAtTime( FALL, t + L - X, X );
				src.connect( e );
				e.connect( A.g );
				src.start( t, Math.random() * buf.duration );
				src.stop( t + L + 0.02 );
				A.grains.push( { src, end: t + L, j } );
				A.next = t + L - X;

			}

		} );

	}

	// rpm 0..~1.1 (idle 0.12 .. rated 1 .. the limiter), load 0..1, vol 0..1, doppler factor; o: the
	// physics' state: limiting, airborne, speed (m/s), speedK (0..1 of top speed), slam, bite (the pump's
	// grip on the water, 0..1), throttle, turbo (boost 0..1), turboLv, bov (count) / bovAmt
	set( rpm, load, vol, doppler = 1, o = {} ) {

		if ( this.dead ) return;
		const ctx = this.ctx, now = ctx.currentTime, P = this.p;
		const { limiting = false, airborne = false, speed = 0, speedK = 0, slam = 0, bite = 1, throttle = load, turbo = 0, turboLv = 0 } = o;
		const tc = 0.05;
		// ---- micro-modulation: four slow random walks (each its own rate), the rider's hand on the throttle
		const W = this.w;
		W[ 0 ] = W[ 0 ] * 0.97 + ( Math.random() - 0.5 ) * 0.12; // pitch wander
		W[ 1 ] = W[ 1 ] * 0.9 + ( Math.random() - 0.5 ) * 0.3; // burble / water lapping (faster)
		W[ 2 ] = W[ 2 ] * 0.95 + ( Math.random() - 0.5 ) * 0.2; // filter / resonance
		W[ 3 ] = W[ 3 ] * 0.985 + ( Math.random() - 0.5 ) * 0.08; // level
		const feather = 1 + 0.008 * W[ 0 ] + 0.005 * Math.sin( now * 1.7 + this.pitch * 9 ) * load + ( Math.random() - 0.5 ) * 0.003;
		const r = Math.max( 0.03, rpm * feather );
		const pr = this.pitch * doppler;
		const rn = clamp( ( r - 0.12 ) / 0.88, 0, 1.15 ); // 0 idle .. 1 rated
		// lugging: hard on it at low speed (deep and throaty), smoothing out at cruise
		const lug = clamp( load * ( 1 - speedK ) * 1.5, 0, 1 );
		const set = ( param, v, k = tc ) => param.setTargetAtTime( v, now, k );
		// ---- the recorded bed: three anchors crossfaded by rpm, each pitched against the rpm it was taken at
		const A = P.anchors;
		const up1 = sm( ( A[ 0 ] + A[ 1 ] ) * 0.5 - 0.13, ( A[ 0 ] + A[ 1 ] ) * 0.5 + 0.09, r );
		const up2 = sm( ( A[ 1 ] + A[ 2 ] ) * 0.5 - 0.06, ( A[ 1 ] + A[ 2 ] ) * 0.5 + 0.17, r );
		const wts = [ 1 - up1, up1 * ( 1 - up2 ), up2 ].map( ( v ) => Math.sin( v * Math.PI / 2 ) );
		const rev = 1 + ( P.rev || 0 ) * Math.pow( rn, 1.3 );
		const rates = A.map( ( a ) => clamp( ( r / a ) ** 0.9 * pr * rev, 0.4, 2.6 ) );
		this.anchors.forEach( ( An, i ) => {

			An.w = wts[ i ];
			set( An.g.gain, wts[ i ], 0.06 );

		} );
		this._grains( now, rates );
		// ---- the engine's own notes
		let fire = 0;
		if ( ! this.turbine ) {

			const R = P.idle + ( P.red - P.idle ) * rn;
			fire = R / 60 * P.cyl * ( P.stroke === 2 ? 1 : 0.5 ) * pr * feather;
			set( this.sawA.frequency, fire );
			set( this.sawB.frequency, fire * Math.pow( 2, ( P.detune * ( 1 + 0.2 * W[ 2 ] ) ) / 1200 ) );
			set( this.half.frequency, fire * 0.5 );
			// the lope: cam speed (half the crank on a four-stroke), deep at idle and off load
			const cam = R / 60 * ( P.stroke === 2 ? 1 : 0.5 ) * pr;
			set( this.lfo.frequency, Math.max( 2, cam * ( 1 + 0.04 * W[ 1 ] ) ), 0.08 );

		} else set( this.lfo.frequency, 3 + 2 * W[ 1 ], 0.2 );

		const offLoad = Math.pow( 1 - clamp( load, 0, 1 ), 1.5 ) * ( 1 - 0.6 * Math.min( 1, rn ) );
		set( this.lfoD.gain, ( P.burble + P.lope ) * offLoad + 0.02, 0.08 );
		// idle burble: the exhaust in the water, its level and tone lapping
		const lap = offLoad * ( 1 - clamp( throttle, 0, 1 ) );
		set( this.am.gain, 1 + 0.1 * lap * W[ 1 ], 0.04 );
		if ( this.chug ) {

			set( this.chug.frequency, fire );
			set( this.chugLP.frequency, clamp( fire * 3 * ( 1 + 0.1 * W[ 2 ] ), 60, 900 ) );
			set( this.chugG.gain, P.chug * ( 1 - 0.65 * sm( 0.25, 0.95, rn ) ) * ( 0.55 + 0.7 * lug + 0.2 * load ) );

		}

		// the growl: driven harder lugging, the exhaust opening with rpm and load (closing again as it lugs)
		const drv = P.drive[ 0 ] + ( P.drive[ 1 ] - P.drive[ 0 ] ) * Math.max( lug, load * 0.5 );
		set( this.drive.gain, drv * ( 1 + 0.05 * W[ 3 ] ) );
		const open = Math.pow( clamp( rn * 0.55 + load * 0.45, 0, 1.1 ), 1.2 ) * ( 1 - 0.35 * lug );
		set( this.growlLP.frequency, ( P.lp[ 0 ] + ( P.lp[ 1 ] - P.lp[ 0 ] ) * open ) * ( 1 + 0.08 * W[ 2 ] ) );
		set( this.growlLP.Q, Math.max( 0.3, P.q + 0.35 * W[ 2 ] + 0.4 * lug ), 0.1 );
		set( this.growlG.gain, P.growl * ( 0.3 + 0.7 * Math.max( load, rn * 0.6 ) ) / Math.sqrt( drv ) * 1.6 );
		set( this.raspBP.frequency, this.turbine ? 500 + 2200 * rn : clamp( fire * 5, 300, 9000 ) );
		set( this.raspG.gain, P.noise * ( this.turbine ? 0.6 + 0.8 * rn : 0.6 + 0.6 * load ) * ( airborne ? 1.5 : 1 ) );
		// ---- whine
		if ( this.whG ) {

			const ty = P.whine.type;
			let f, gw;
			if ( ty === 'turbine' ) {

				f = 2400 + 4600 * Math.min( 1.1, rn ); gw = 0.25 + 0.75 * rn;

			} else if ( ty === 'supercharger' ) {

				f = 700 + 3800 * Math.min( 1.1, rn ); gw = Math.pow( rn, 1.4 ) * ( 0.4 + 0.6 * load );

			} else if ( ty === 'gears' ) {

				f = 380 + 1100 * rn; gw = rn * ( 0.3 + 0.7 * load );

			} else if ( ty === 'turbodiesel' ) {

				f = 1800 + 3200 * rn * rn; gw = rn * rn * load;

			} else {

				// the jet pump's impeller (screams when it sucks air)
				f = 900 + 1700 * rn; gw = ( 0.2 + 0.8 * rn ) * ( airborne ? 2 : 1 );

			}

			set( this.wh1.frequency, f * pr );
			set( this.wh2.frequency, f * 2.01 * pr );
			set( this.whG.gain, P.whine.g * gw );

		}

		// air in the pump: flying, or the intake / prop ventilating over a crest under power
		const air = airborne ? 1 : clamp( ( 1 - bite ) * 1.6, 0, 1 ) * clamp( throttle, 0, 1 );
		set( this.hissBP.frequency, 2600 + 2400 * rn, 0.1 );
		set( this.hissG.gain, P.hiss * air * ( 0.5 + 0.5 * rn ), air > 0.2 ? 0.02 : 0.12 );
		// ---- the hull: drumming with speed under load, a thump on a slam; quiet in the air
		set( this.rumLP.frequency, 80 + Math.min( 30, speed ) * 4, 0.1 );
		set( this.rumG.gain, vol * ( airborne ? 0.02 : Math.min( 0.6, 0.18 * Math.min( 1, speed / 25 ) * ( 0.4 + load ) + slam * 0.9 ) ), slam > 0.1 ? 0.01 : 0.12 );
		// ---- splashdown: the top end dulls for a moment in the spray
		if ( slam > this._slamEnv + 0.08 ) this._slamEnv = slam;
		this._slamEnv *= 0.94;
		set( this.splash.gain, - 11 * this._slamEnv - ( airborne ? 1.5 : 0 ), 0.03 );
		// ---- the limiter: crisp fuel cuts, the note dropping out and the exhaust snapping shut
		if ( limiting && now >= this._cutNext ) {

			const d = 0.022 + Math.random() * 0.014;
			this.cut.gain.cancelScheduledValues( now );
			this.cut.gain.setTargetAtTime( 0.18 + Math.random() * 0.12, now, 0.003 );
			this.cut.gain.setTargetAtTime( 1, now + d, 0.006 );
			this._cutNext = now + d + 0.03 + Math.random() * 0.03;

		}

		// ---- the turbo: the shaft's whistle rising with the boost
		if ( turboLv > 0 ) {

			const T = this._turboNodes();
			const b = clamp( turbo, 0, 1.2 );
			const fw = ( 1500 + 6200 * Math.pow( b, 0.75 ) ) * ( turboLv === 2 ? 0.85 : turboLv === 3 ? 1.12 : 1 ) * pr;
			set( T.o1.frequency, fw, 0.04 );
			set( T.o2.frequency, fw * 1.49, 0.04 );
			set( T.bp.frequency, fw * 0.92, 0.04 );
			set( T.g.gain, 0.029 * ( [ 0, 0.8, 1, 1.15 ][ turboLv ] || 1 ) * Math.pow( b, 1.4 ) * ( 0.35 + 0.65 * clamp( throttle, 0, 1 ) ), 0.05 );
			if ( this._bov === null ) this._bov = o.bov || 0;
			if ( ( o.bov || 0 ) !== this._bov ) {

				this._bov = o.bov || 0;
				this.blowOff( o.bovAmt || 0, vol * P.vol );

			}

		} else if ( this.turboNodes ) set( this.turboNodes.g.gain, 0 );

		// ---- the voice's level
		set( this.gain.gain, vol * P.vol * ( 0.42 + 0.58 * Math.max( load, Math.min( 1, rn ) * 0.7 ) ) * ( 1 + 0.04 * W[ 3 ] ), 0.06 );

	}

	place( x, y, z ) {

		if ( ! this.panner ) return;
		const p = this.panner, now = this.ctx.currentTime;
		if ( p.positionX ) {

			p.positionX.setTargetAtTime( x, now, 0.03 );
			p.positionY.setTargetAtTime( y, now, 0.03 );
			p.positionZ.setTargetAtTime( z, now, 0.03 );

		} else p.setPosition( x, y, z );

	}

	stop() {

		if ( this.dead ) return;
		this.dead = true;
		const now = this.ctx.currentTime;
		this.gain.gain.cancelScheduledValues( now );
		this.gain.gain.setTargetAtTime( 0, now, 0.08 );
		setTimeout( () => {

			for ( const s of [ ...this._srcs, ...this.anchors.flatMap( ( A ) => A.grains.map( ( G ) => G.src ) ) ] ) try {

				s.stop();

			} catch ( e ) { /* already */ }

			this.gain.disconnect();

		}, 600 );

	}

}
