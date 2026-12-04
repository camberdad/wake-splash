// Driving controls: keyboard, a gamepad (standard mapping) and the touch stick (Water Wars' TouchControls
// press the WASD keys). Returns the frame's driving state; edge-triggered actions come back once.
//
//   throttle   W / Up / RT            brake / reverse  S / Down / LT
//   steer      A D / Left Right / stick
//   nitrous    Shift / Space / A      trim down / up   Q / E, LB / RB
//   camera     C / V / Y              look back        B (hold) / right stick click
//   reset      R / X                  pause            Esc / Start (P stays photo mode)
//   home menu  Tab / Back (Select)    the main menu over free ride, where you are
//   job 1 2 3  1 2 3 / d-pad up, left, right (a delivery offer at a dock)

export class RaceInput {

	constructor( input ) {

		this.input = input;
		this.prev = {};
		this.state = { throttle: 0, brake: 0, steer: 0, nitro: false, lookBack: false, trimDown: false, trimUp: false, camera: false, reset: false, pause: false, any: false };

	}

	_pad() {

		try {

			const pads = navigator.getGamepads ? navigator.getGamepads() : [];
			for ( const p of pads ) if ( p && p.connected && p.mapping === 'standard' ) return p;
			for ( const p of pads ) if ( p && p.connected ) return p;

		} catch ( e ) { /* no gamepads */ }

		return null;

	}

	read() {

		const I = this.input, s = this.state;
		const k = ( c ) => I.down( c );
		let thr = ( k( 'KeyW' ) || k( 'ArrowUp' ) ) ? 1 : 0;
		let brk = ( k( 'KeyS' ) || k( 'ArrowDown' ) ) ? 1 : 0;
		let steer = ( ( k( 'KeyA' ) || k( 'ArrowLeft' ) ) ? 1 : 0 ) - ( ( k( 'KeyD' ) || k( 'ArrowRight' ) ) ? 1 : 0 );
		let nitro = k( 'ShiftLeft' ) || k( 'ShiftRight' ) || k( 'Space' ) || ( I.touchMode && I.mouseDown );
		let look = k( 'KeyB' );
		const edge = {};
		const hit = ( name, v ) => {

			edge[ name ] = v && ! this.prev[ name ];
			this.prev[ name ] = v;

		};

		const pad = this._pad();
		let pTrimD = false, pTrimU = false, pCam = false, pReset = false, pPause = false, pHome = false, pJob = [ false, false, false ];
		if ( pad ) {

			const b = ( i ) => pad.buttons[ i ] ? pad.buttons[ i ].value || ( pad.buttons[ i ].pressed ? 1 : 0 ) : 0;
			const ax = pad.axes[ 0 ] || 0;
			if ( Math.abs( ax ) > 0.12 ) steer = - Math.sign( ax ) * ( ( Math.abs( ax ) - 0.12 ) / 0.88 ) ** 1.4;
			thr = Math.max( thr, b( 7 ) );
			brk = Math.max( brk, b( 6 ) );
			nitro = nitro || b( 0 ) > 0.5;
			look = look || b( 11 ) > 0.5;
			pTrimD = b( 4 ) > 0.5; pTrimU = b( 5 ) > 0.5; pCam = b( 3 ) > 0.5; pReset = b( 2 ) > 0.5; pPause = b( 9 ) > 0.5; pHome = b( 8 ) > 0.5;
			pJob = [ b( 12 ) > 0.5, b( 14 ) > 0.5, b( 15 ) > 0.5 ];

		}

		hit( 'trimDown', k( 'KeyQ' ) || pTrimD );
		hit( 'trimUp', k( 'KeyE' ) || pTrimU );
		hit( 'camera', k( 'KeyC' ) || k( 'KeyV' ) || pCam );
		hit( 'reset', k( 'KeyR' ) || pReset );
		hit( 'pause', k( 'Escape' ) || pPause );
		hit( 'home', k( 'Tab' ) || pHome );
		for ( let i = 0; i < 3; i ++ ) hit( 'job' + i, k( 'Digit' + ( i + 1 ) ) || k( 'Numpad' + ( i + 1 ) ) || pJob[ i ] );
		s.throttle = thr;
		s.brake = brk;
		s.steer = Math.max( - 1, Math.min( 1, steer ) );
		s.nitro = !! nitro;
		s.lookBack = !! look;
		s.trimDown = edge.trimDown; s.trimUp = edge.trimUp; s.camera = edge.camera; s.reset = edge.reset; s.pause = edge.pause; s.home = edge.home;
		s.job = edge.job0 ? 0 : edge.job1 ? 1 : edge.job2 ? 2 : - 1;
		s.any = thr > 0 || brk > 0 || steer !== 0;
		s.pad = !! pad;
		return s;

	}

}
