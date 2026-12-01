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

};

export const TRACK_ORDER = [ 'bay', 'points', 'west', 'oval', 'gp', 'drag' ];
