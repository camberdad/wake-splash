// Wake Splash's race courses on the Water Wars island. Coordinates in metres (x east, z south; the bay
// and the pier are at the south coast, the open ocean to the south).
//
// A course is a smooth closed (or, for a drag race, open) line through control points; Course.js lays
// buoy gates along it (red buoy to port, yellow to starboard: pass between them), the start / finish
// arch and the racing line the AI follow. width: the gates' width (m). spacing: gate spacing (m).
// sea: the conditions (AppUI sea presets), time: the hour of the day. minDepth: the shallowest water
// the course is laid over (checked by test/race-tracks.mjs).

export const TRACKS = {

	bay: {
		name: 'Harbour Bay Sprint',
		blurb: 'A tight blast round the bay under the village, past the pier head. Flat water, short straights, every buoy counts.',
		loop: true, width: 24, spacing: 70, laps: 3, sea: 'Calm', time: 15.5, minDepth: 2.5,
		points: [ [ - 110, 135 ], [ 0, 112 ], [ 110, 130 ], [ 155, 205 ], [ 110, 285 ], [ 0, 262 ], [ - 110, 292 ], [ - 150, 215 ] ],
	},

	points: {
		name: 'Twin Points',
		blurb: 'Out of the bay and round both headlands. Long sweepers, a run along the cliffs and the swell rolling in off the open sea.',
		loop: true, width: 30, spacing: 95, laps: 2, sea: 'Breezy', time: 10.5, minDepth: 3.5,
		points: [ [ 0, 170 ], [ 105, 232 ], [ 200, 362 ], [ 335, 395 ], [ 450, 320 ], [ 490, 430 ], [ 300, 480 ], [ 0, 430 ], [ - 260, 450 ], [ - 420, 380 ], [ - 370, 290 ], [ - 230, 330 ], [ - 140, 210 ] ],
	},

	west: {
		name: 'West Cliffs Slalom',
		blurb: 'Along the foot of the west cliffs through a slalom of buoys, then back down the outside in open water.',
		loop: true, width: 26, spacing: 60, laps: 2, sea: 'Breezy', time: 17.8, minDepth: 3,
		points: [ [ - 340, 345 ], [ - 425, 235 ], [ - 470, 110 ], [ - 540, 10 ], [ - 610, - 90 ], [ - 700, - 120 ], [ - 760, - 30 ], [ - 690, 110 ], [ - 600, 260 ], [ - 470, 380 ] ],
		slalom: [ 0.08, 0.5 ], // the stretch (fraction of the lap) where the gates alternate side to side
	},

	oval: {
		name: 'Blue Water Oval',
		blurb: 'Offshore racing as it should be: two long straights in deep blue water and two big sweeping turns. Top speed wins.',
		loop: true, width: 46, spacing: 160, laps: 3, sea: 'Choppy', time: 13, minDepth: 8,
		oval: { cx: 0, cz: 760, half: 430, r: 270 },
	},

	gp: {
		name: 'Island Grand Prix',
		blurb: 'One lap of the whole island, past the beaches, the cliffs and the sea stacks. Endurance, navigation, and nerve.',
		loop: true, width: 36, spacing: 140, laps: 1, sea: 'Breezy', time: 8.5, minDepth: 4,
		// generated from the coastline 120 m out (Course.coastLoop, tools/race/tracks.mjs), cut straight across
		// the bay's mouth
		points: [ [ - 30, 330 ], [ 100, 345 ], [ 210, 450 ], [ 370, 452 ], [ 441, 342 ], [ 496, 198 ], [ 525, 90 ], [ 539, - 12 ], [ 599, - 112 ], [ 672, - 220 ], [ 718, - 320 ], [ 735, - 457 ], [ 707, - 563 ], [ 651, - 687 ], [ 578, - 769 ], [ 465, - 843 ], [ 373, - 888 ], [ 261, - 937 ], [ 167, - 957 ], [ 50, - 961 ], [ - 40, - 965 ], [ - 153, - 960 ], [ - 241, - 940 ], [ - 329, - 912 ], [ - 434, - 862 ], [ - 537, - 800 ], [ - 621, - 742 ], [ - 685, - 635 ], [ - 727, - 543 ], [ - 727, - 417 ], [ - 707, - 320 ], [ - 662, - 210 ], [ - 607, - 136 ], [ - 536, - 56 ], [ - 499, 14 ], [ - 475, 131 ], [ - 448, 241 ], [ - 380, 377 ], [ - 295, 466 ], [ - 150, 380 ] ],
	},

	drag: {
		name: 'Harbour Drag Strip',
		blurb: 'An eighth of a mile, flat out, side by side. The old Downeast way of settling an argument.',
		loop: false, width: 70, spacing: 50, laps: 1, sea: 'Calm', time: 18.6, minDepth: 3,
		points: [ [ - 160, 230 ], [ 110, 230 ] ],
		drag: true,
	},

	hairpins: {
		name: 'Harbour Hairpins',
		blurb: 'The bay folded back on itself: two hairpins either side of the pier head and a flat-out run across the mouth.',
		loop: true, width: 22, spacing: 55, laps: 3, sea: 'Calm', time: 8.2, minDepth: 2.5,
		points: [ [ - 120, 140 ], [ - 20, 122 ], [ 60, 150 ], [ 30, 196 ], [ 105, 205 ], [ 150, 255 ], [ 95, 300 ], [ 15, 278 ], [ - 70, 305 ], [ - 150, 268 ], [ - 110, 225 ], [ - 165, 180 ] ],
	},

	stacks: {
		name: 'East Point Stacks',
		blurb: 'Out past the sea stacks off the east headland, round the point and back through the swell.',
		loop: true, width: 28, spacing: 80, laps: 2, sea: 'Breezy', time: 18.2, minDepth: 3.5,
		points: [ [ 130, 255 ], [ 230, 330 ], [ 345, 335 ], [ 450, 360 ], [ 440, 450 ], [ 300, 470 ], [ 170, 420 ], [ 90, 330 ] ],
	},

	eastcoast: {
		name: 'East Coast Run',
		blurb: 'North along the east cliffs, round the point, and back down the outside in open water.',
		loop: true, width: 34, spacing: 120, laps: 2, sea: 'Choppy', time: 11.5, minDepth: 4,
		points: [ [ 441, 342 ], [ 496, 198 ], [ 525, 90 ], [ 545, - 12 ], [ 600, - 112 ], [ 672, - 220 ], [ 730, - 330 ], [ 850, - 300 ], [ 820, - 140 ], [ 720, 20 ], [ 680, 180 ], [ 620, 330 ], [ 530, 420 ] ],
	},

	kite: {
		name: 'Southern Kite',
		blurb: 'A huge kite of buoys far offshore: long straights, two fast sweepers and two hard corners. Built for 100 mph.',
		loop: true, width: 48, spacing: 170, laps: 2, sea: 'Breezy', time: 16.8, minDepth: 8,
		points: [ [ - 450, 600 ], [ 0, 545 ], [ 450, 600 ], [ 640, 780 ], [ 300, 1000 ], [ - 300, 1000 ], [ - 640, 780 ] ],
	},

	westdash: {
		name: 'West Coast Dash',
		blurb: 'Point to point: from the west headland up the cliffs to the north-west corner. No laps, no second chances.',
		loop: false, width: 34, spacing: 110, laps: 1, sea: 'Breezy', time: 17.2, minDepth: 4,
		points: [ [ - 295, 466 ], [ - 380, 377 ], [ - 448, 241 ], [ - 475, 131 ], [ - 499, 14 ], [ - 536, - 56 ], [ - 607, - 136 ], [ - 662, - 210 ], [ - 707, - 320 ], [ - 727, - 417 ] ],
	},

	eastdash: {
		name: 'East Coast Dash',
		blurb: 'Point to point: round the east headland and flat out up the east coast to the north-east cape.',
		loop: false, width: 34, spacing: 110, laps: 1, sea: 'Choppy', time: 9.4, minDepth: 4,
		points: [ [ 210, 450 ], [ 370, 452 ], [ 441, 342 ], [ 496, 198 ], [ 525, 90 ], [ 545, - 12 ], [ 600, - 112 ], [ 672, - 220 ], [ 718, - 320 ], [ 735, - 457 ] ],
	},

	northdash: {
		name: 'North Shore Sprint',
		blurb: 'Point to point along the island’s wild north shore, under the highest cliffs, in the long ocean swell.',
		loop: false, width: 36, spacing: 120, laps: 1, sea: 'Choppy', time: 7.6, minDepth: 4,
		points: [ [ 651, - 687 ], [ 578, - 769 ], [ 465, - 843 ], [ 373, - 888 ], [ 261, - 937 ], [ 167, - 957 ], [ 50, - 961 ], [ - 40, - 965 ], [ - 153, - 960 ], [ - 241, - 940 ], [ - 329, - 912 ], [ - 434, - 862 ], [ - 537, - 800 ], [ - 621, - 742 ] ],
	},

	reef: {
		name: 'Smugglers’ Reef',
		blurb: 'A tight, twisting loop over the reefs off the south-west point. Shallow water, short straights and a hairpin at each end.',
		loop: true, width: 24, spacing: 60, laps: 3, sea: 'Calm', time: 14.2, minDepth: 3,
		points: [ [ - 420, 300 ], [ - 300, 330 ], [ - 230, 420 ], [ - 300, 500 ], [ - 200, 560 ], [ - 330, 620 ], [ - 470, 560 ], [ - 420, 470 ], [ - 520, 400 ] ],
	},

	nwpass: {
		name: 'Northwest Passage',
		blurb: 'Up the inside of the north-west corner under the cliffs, round the cape and back down the outside in the open swell.',
		loop: true, width: 30, spacing: 100, laps: 2, sea: 'Breezy', time: 16.4, minDepth: 5,
		points: [ [ - 660, - 210 ], [ - 720, - 420 ], [ - 700, - 600 ], [ - 600, - 760 ], [ - 470, - 870 ], [ - 560, - 960 ], [ - 760, - 860 ], [ - 880, - 620 ], [ - 860, - 380 ], [ - 780, - 200 ] ],
	},

	cape: {
		name: 'Cape Breaker',
		blurb: 'Round the island’s north-east cape and out where the ocean swell breaks on it: fast, rough and a long way from the harbour.',
		loop: true, width: 34, spacing: 120, laps: 2, sea: 'Choppy', time: 12.2, minDepth: 4.5,
		points: [ [ 640, - 250 ], [ 740, - 400 ], [ 770, - 580 ], [ 700, - 740 ], [ 560, - 860 ], [ 660, - 960 ], [ 860, - 820 ], [ 940, - 560 ], [ 900, - 330 ], [ 780, - 180 ] ],
	},

	northloop: {
		name: 'North Shore Circuit',
		blurb: 'Three kilometres of deep water under the north cliffs: a flat-out run along the shore and back down the outside in the long ocean swell.',
		loop: true, width: 36, spacing: 130, laps: 2, sea: 'Choppy', time: 7.4, minDepth: 8,
		points: [ [ - 440, - 900 ], [ - 200, - 945 ], [ 200, - 945 ], [ 440, - 900 ], [ 600, - 900 ], [ 700, - 950 ], [ 700, - 1010 ], [ 600, - 1045 ], [ 300, - 1050 ], [ - 300, - 1050 ], [ - 600, - 1045 ], [ - 700, - 1010 ], [ - 700, - 950 ], [ - 600, - 900 ] ],
	},

};

export const TRACK_ORDER = [ 'bay', 'hairpins', 'points', 'reef', 'stacks', 'west', 'nwpass', 'eastcoast', 'cape', 'northloop', 'oval', 'kite', 'gp', 'westdash', 'eastdash', 'northdash', 'drag' ];
