// app-workout-presets.js -- one-tap preset workouts: warm-ups, mobility routines, grip and plyometrics.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). Classic
// <script>, loaded after app-set-extras.js; see app-goals.js's header for what load order does and
// doesn't constrain. Spec: docs/TRAINING_PROGRAM_SPEC.md, section 5. Sources and the reasoning
// behind every number: the "Gymnastics Progressions Blueprint" doc, Mobility workouts tab, and the
// "6-Month Cut & Health Plan" doc's grip and plyometrics sections.
//
// ---- A preset is pure data, and creating one is just creating a workout ----
// Same idea as SKILL_TEMPLATES: a preset is a shape over ordinary records. Picking one makes a normal
// exercise-list workout -- a Warmup, a Mobility, or a Free Entry weights workout -- that you can then
// rename, edit, reorder and schedule in a phase like any other. Nothing stays linked to the preset
// (only `presetKey` records where it came from), so editing your copy never fights a shipped list.
//
// ---- Which type each one is ----
// WARMUP is what you do right before a session (Molding Mobility warm-up, GMB wrists, Limber 11, the
// Knee Ability Zero drills, the Skill Day warm-up). MOBILITY stands alone or follows a session (Daily
// 10, the joint circuit, Starting Stretching, the Skill Day focuses, Tom Merrick's five, the full
// Knee Ability Zero flow, the splits). Grip and plyometrics are strength work, so they're Free Entry
// WEIGHTS workouts.
//
// ---- How a drill becomes an exercise ----
//  - `hold: 60`  -> the Hold (time) set type with that target, so the hold timer runs it.
//  - `reps: [a, b]` -> Straight sets with that rep range.
//  - `side: true` -> one set per side, so a 1-set "60 s each side" stretch becomes 2 sets named
//    "(L/R)": log the left, then the right. Simpler to log than a per-side field nobody else reads.
//  - `cues` ride along on the exercise as `cues: [{ text, source }]`, ready for the Cues dropdown.
//    `source: 'standard'` marks a cue (or a number) the original routine didn't give -- the † in the
//    blueprint doc.

function presetDrill(name, spec) { return Object.assign({ name }, spec); }

const WORKOUT_PRESETS = [
  // ---------------- WARMUPS ----------------
  {
    key: 'molding-warmup', type: 'warmup', name: 'Molding Mobility warm-up', group: 'Warm-up',
    blurb: '6 drills, 5-10 reps, 2-3 rounds. Before any workout.', source: 'phrakture.github.io/molding-mobility',
    drills: [
      presetDrill('Wall extensions', { sets: 2, reps: [5, 10], cues: ['Hips, shoulders, elbows and forearms stay on the wall'] }),
      presetDrill('Band dislocates', { sets: 2, reps: [5, 10], cues: ['Arms straight the whole time; widen the grip if the elbows bend'] }),
      presetDrill('Cat / camel bends', { sets: 2, reps: [5, 10], cues: ['Move one segment at a time'] }),
      presetDrill('Full body circles', { sets: 2, reps: [5, 10], cues: ['Both directions'] }),
      presetDrill('Front leg swings', { sets: 2, reps: [5, 10], side: true, cues: ['Swing, don’t kick'] }),
      presetDrill('Side leg swings', { sets: 2, reps: [5, 10], side: true, cues: ['Swing, don’t kick'] }),
    ],
  },
  {
    key: 'gmb-wrists', type: 'warmup', name: 'GMB wrist routine', group: 'Warm-up',
    blurb: '12 drills, one round. Before handstands, planche work and push-ups.', source: 'gmb.io/wrists',
    drills: [
      presetDrill('Wrist shakes', { sets: 1, hold: 15 }),
      presetDrill('Wrist circles', { sets: 1, reps: [5, 10], cues: ['Fists, elbows close to the body, palms down; both directions'] }),
      presetDrill('Close / open', { sets: 1, reps: [10, 10], cues: ['Squeeze hard, then relax completely'] }),
      presetDrill('Elbow rotations', { sets: 1, reps: [5, 20], cues: ['Palms forward and flat; only the elbows turn'] }),
      presetDrill('Finger slides', { sets: 1, reps: [5, 20], cues: ['Pinch fingers and thumb together as you slide, then open'] }),
      presetDrill('Finger pulses', { sets: 1, reps: [5, 20], cues: ['Fingers spread; fingers and top of the hand stay down while the palms lift'] }),
      presetDrill('Palm-heel-up side to sides', { sets: 1, reps: [5, 20], cues: ['Lift the heels of the hands; weight on the knuckles'] }),
      presetDrill('Wrist side to sides', { sets: 1, reps: [10, 20], cues: ['Palms flat, fingers pointing out to the sides'] }),
      presetDrill('Backward-facing wrist pulses', { sets: 1, reps: [5, 5], cues: ['Fingers toward the knees; hold the 5th rep 10-20 s'] }),
      presetDrill('Rear-facing wrist pulses (palms up)', { sets: 1, reps: [5, 5], cues: ['Backs of the hands down; hold the 5th rep 10-20 s'] }),
      presetDrill('Forward-facing wrist pulses', { sets: 1, reps: [5, 5], cues: ['Hold the 5th rep 10-20 s'] }),
      presetDrill('Plank circles', { sets: 1, reps: [5, 5], cues: ['On hands and knees; 5 each direction'] }),
    ],
  },
  {
    key: 'limber-11', type: 'warmup', name: 'Limber 11', group: 'Warm-up',
    blurb: 'Joe DeFranco’s 11 hip and lower-back drills. Before leg days.', source: 'defrancostraining.com',
    drills: [
      presetDrill('Foam roll IT band', { sets: 1, reps: [10, 15], side: true, cues: ['Slow passes, hip to just above the knee', { text: 'Reps are passes', source: 'standard' }] }),
      presetDrill('Foam roll adductors', { sets: 1, reps: [10, 15], side: true, cues: ['Roller at 45°; start high in the groin, slow long passes to halfway down'] }),
      presetDrill('Glute release (lacrosse ball)', { sets: 1, hold: 60, side: true, cues: ['30 s to 2 min per side; pause on tender spots'] }),
      presetDrill('Bent-knee iron cross', { sets: 1, reps: [5, 10], side: true, cues: [{ text: 'Shoulders stay on the floor', source: 'standard' }] }),
      presetDrill('Roll-overs into V-sits', { sets: 1, reps: [10, 10], cues: [{ text: 'Roll back, then sit up into a wide straddle and reach forward', source: 'standard' }] }),
      presetDrill('Rocking frog stretch', { sets: 1, reps: [10, 10], cues: [{ text: 'Knees wide, back flat; rock the hips back', source: 'standard' }] }),
      presetDrill('Fire hydrant circles', { sets: 1, reps: [20, 20], side: true, cues: ['10 forward + 10 back per side'] }),
      presetDrill('Mountain climbers (hip stretch)', { sets: 1, reps: [10, 10], side: true, cues: [{ text: 'Front foot lands outside the hand; sink the hips', source: 'standard' }] }),
      presetDrill('Cossack squats', { sets: 1, reps: [5, 10], side: true, cues: [{ text: 'Bent-leg heel stays down; chest up', source: 'standard' }] }),
      presetDrill('Seated piriformis stretch', { sets: 1, hold: 30, side: true, cues: ['20-30 s per side'] }),
      presetDrill('Rear-foot-elevated hip flexor stretch', { sets: 1, reps: [5, 10], side: true, cues: ['3 s hold each rep; don’t arch the lower back to get more stretch'] }),
    ],
  },
  {
    key: 'kaz-warmup', type: 'warmup', name: 'Knee Ability Zero drills', group: 'Warm-up',
    blurb: 'Drills 2-7 of Ben Patrick’s Zero flow. Before lower-body days.', source: 'Knees Over Toes · ATG Zero',
    drills: [
      presetDrill('Tibialis raise', { sets: 1, reps: [25, 25], cues: [{ text: 'Back against a wall, heels down; lift the toes high, lower slowly', source: 'standard' }] }),
      presetDrill('FHL calf raise', { sets: 1, reps: [25, 25], cues: [{ text: 'Big toe up on a plate; drive through the big toe', source: 'standard' }] }),
      presetDrill('Tibialis raise (2nd)', { sets: 1, reps: [25, 25] }),
      presetDrill('KOT calf raise', { sets: 1, reps: [25, 25], cues: [{ text: 'Knees bent and forward over the toes', source: 'standard' }] }),
      presetDrill('Patrick step', { sets: 1, reps: [25, 25], cues: [{ text: 'Lower the heel slowly; the working knee travels over the toes', source: 'standard' }] }),
      presetDrill('Zero ATG split squat', { sets: 5, reps: [5, 5], cues: [{ text: 'Front knee past the toes, hamstring to calf; hold a support as needed', source: 'standard' }] }),
    ],
  },
  {
    key: 'skillday-warmup', type: 'warmup', name: 'Skill Day warm-up', group: 'Warm-up',
    blurb: 'r/bodyweightfitness Skill Day: shoulder prep + deadbugs. Wrists: add GMB wrists.', source: 'r/bodyweightfitness Skill Day',
    drills: [
      presetDrill('Trap-3 raise', { sets: 1, reps: [10, 10], cues: [{ text: 'Thumbs up, arm in a Y; lift from the lower trap, no shrug', source: 'standard' }] }),
      presetDrill('Band external rotation', { sets: 1, reps: [10, 10], cues: [{ text: 'Elbow pinned to the side; rotate out slowly', source: 'standard' }] }),
      presetDrill('Serratus wall slides', { sets: 1, reps: [10, 10], cues: [{ text: 'Forearms on the wall; push the wall away as you slide up', source: 'standard' }] }),
      presetDrill('Deadbugs', { sets: 1, hold: 30, cues: [{ text: 'Lower back pressed into the floor; exhale fully', source: 'standard' }] }),
    ],
  },

  // ---------------- MOBILITY ----------------
  {
    key: 'daily-10', type: 'mobility', name: 'Daily 10', group: 'Mobility',
    blurb: 'The plan’s 10-minute morning routine.', source: '6-Month Plan',
    drills: [
      presetDrill('Wrist circles', { sets: 1, reps: [10, 10], cues: [{ text: 'Slow, full range; both directions', source: 'standard' }] }),
      presetDrill('Palm and fingertip rocks', { sets: 1, reps: [10, 10], cues: [{ text: 'Forward, backward, fingers turned out; elbows locked', source: 'standard' }] }),
      presetDrill('Band shoulder dislocates', { sets: 2, reps: [10, 10], cues: [{ text: 'Wide grip, narrow it over time; ribs down', source: 'standard' }] }),
      presetDrill('Couch stretch', { sets: 1, hold: 60, side: true, cues: [{ text: 'Squeeze the back-leg glute; tuck the pelvis', source: 'standard' }] }),
      presetDrill('90/90 hip stretch', { sets: 1, hold: 60, side: true, cues: [{ text: 'Tall spine, lean over the front shin', source: 'standard' }] }),
      presetDrill('Deep squat hold', { sets: 1, hold: 90, cues: [{ text: 'Heels down, push the knees out; 60-120 s', source: 'standard' }] }),
      presetDrill('Cat-cow', { sets: 1, reps: [10, 10], cues: [{ text: 'Inhale into cow, exhale into cat', source: 'standard' }] }),
    ],
  },
  {
    key: 'molding-joints', type: 'mobility', name: 'Molding Mobility joint circuit', group: 'Mobility',
    blurb: '17 joint circles, 5-10 each way, daily. Once a week: reps = your age.', source: 'phrakture.github.io/molding-mobility',
    drills: [
      ['3-plane neck movement', 'Nod, tilt, turn'], ['Finger flexion / extension', 'Open the hand fully, then a fist'],
      ['Wrist circles', 'Fist; draw a circle with the index-finger knuckle'], ['Elbow circles', ''], ['Large arm circles', ''],
      ['Circular shrugs', ''], ['Torso twists', 'Arms straight, palms up'], ['Side bends', ''],
      ['Forward / back bends', 'Round loosely forward, arch back at the top'], ['Pelvic tilts', ''], ['Hula-hoop hip circles', ''],
      ['Leg rotations', ''], ['High knee raises', 'In place'], ['Butt kicks', 'In place'],
      ['Ankle circles', 'Point the toes; circle with the big toe'], ['Ankle tilts', 'Left and right, no twisting'],
      ['Toe flexion / extension', 'Lift the toes, then curl them'],
    ].map(([name, cue]) => presetDrill(name, { sets: 1, reps: [5, 10], cues: ['Medium-slow pace, to the edge of your range without discomfort; both directions'].concat(cue ? [cue] : []) })),
  },
  {
    key: 'starting-stretching', type: 'mobility', name: 'Starting Stretching', group: 'Mobility',
    blurb: '9 stretches, 60 s each, after every workout. Levels in the cues.', source: 'phrakture.github.io/starting-stretching',
    drills: [
      presetDrill('Shoulder extension', { sets: 1, hold: 60, cues: ['Hands on an overhead object, arms straight; push the head and chest through', 'Levels: palms down → elbows down, prayer hands → palms up or chin-up-grip hang'] }),
      presetDrill('Underarm shoulder stretch', { sets: 1, hold: 60, cues: ['Seated, hands behind; slide the hips forward, arms straight', 'Levels: hands shoulder-width → narrow with a stick or band → German hang'] }),
      presetDrill('Rear hand clasp', { sets: 1, hold: 60, side: true, cues: ['One hand overhead, the other behind the lower back', 'Levels: towel or strap → grab fingers → grab wrists'] }),
      presetDrill('Full squat', { sets: 1, hold: 60, cues: ['Heels down, as deep as possible, knees pressed out', 'Levels: hold → chest and head high → vertical torso, toes forward'] }),
      presetDrill('Standing pike', { sets: 1, hold: 60, cues: ['Hinge with a flat back, reach 1-2 ft in front of the toes; below parallel, grab the calves', 'To stand: bend the knees and drop the hips first'] }),
      presetDrill('Kneeling lunge', { sets: 1, hold: 60, side: true, cues: ['Squeeze the glutes, press the pelvis forward; torso upright', 'Levels: hands on the front leg → hands at the sides → rear foot pulled to the glutes'] }),
      presetDrill('Butterfly', { sets: 1, hold: 60, cues: ['Soles together; press the knees toward the floor', 'Levels: by strength → lean forward, elbows press → chest to legs'] }),
      presetDrill('Backbend', { sets: 1, hold: 60, cues: ['A pinch in the lower back means the form is wrong', 'Levels: glute bridge → camel → full bridge'] }),
      presetDrill('Lying twist', { sets: 1, hold: 60, side: true, cues: ['Shoulders stay down; head turned away from the crossing leg', 'Levels: knees at 90° with arm press → straight leg with arm → straight leg, no arm'] }),
    ],
  },
  {
    key: 'skillday-general', type: 'mobility', name: 'Skill Day: General mobility', group: 'Mobility',
    blurb: 'r/bodyweightfitness Skill Day focus A. Sets and holds are standard values.', source: 'r/bodyweightfitness Skill Day',
    drills: [
      presetDrill('Yuri’s banded shoulder drills', { sets: 1, reps: [10, 10], cues: [{ text: 'Arms straight, slow and controlled', source: 'standard' }] }),
      presetDrill('Banded clamshell', { sets: 2, reps: [15, 15], side: true, cues: [{ text: 'Hips stacked; don’t roll back', source: 'standard' }] }),
      presetDrill('Hip flexor stretch (half-kneeling)', { sets: 2, hold: 45, side: true, cues: [{ text: 'Tuck the pelvis and squeeze the back glute', source: 'standard' }] }),
      presetDrill('Hamstring stretch', { sets: 2, hold: 45, side: true, cues: [{ text: 'Hinge with a flat back', source: 'standard' }] }),
      presetDrill('Shoulder extension stretch', { sets: 2, hold: 45, cues: [{ text: 'Hands behind on a bench; chest tall, no shrug', source: 'standard' }] }),
      presetDrill('Shoulder flexion stretch', { sets: 2, hold: 45, cues: [{ text: 'Arms overhead on a wall or bench; ribs down', source: 'standard' }] }),
    ],
  },
  {
    key: 'skillday-pancake', type: 'mobility', name: 'Skill Day: Pancake', group: 'Mobility',
    blurb: 'Skill Day focus B: straddle and hip opening.', source: 'r/bodyweightfitness Skill Day',
    drills: [
      presetDrill('Butterfly stretch', { sets: 2, hold: 45, cues: [{ text: 'Sit tall, hinge from the hips', source: 'standard' }] }),
      presetDrill('Frog stretch', { sets: 2, hold: 45, cues: [{ text: 'Knees and ankles in line; rock gently', source: 'standard' }] }),
      presetDrill('Pancake good morning', { sets: 3, reps: [10, 10], cues: [{ text: 'Flat back, tip the pelvis forward, light load', source: 'standard' }] }),
      presetDrill('Horse stance', { sets: 3, hold: 45, cues: [{ text: 'Knees track over the toes; thighs toward parallel', source: 'standard' }] }),
    ],
  },
  {
    key: 'skillday-overhead', type: 'mobility', name: 'Skill Day: Overhead', group: 'Mobility',
    blurb: 'Skill Day focus C: shoulders for the handstand.', source: 'r/bodyweightfitness Skill Day',
    drills: [
      presetDrill('Thoracic extensions (foam roller)', { sets: 2, reps: [10, 10], cues: [{ text: 'Support the head; ribs don’t flare', source: 'standard' }] }),
      presetDrill('Overhead lift-offs', { sets: 3, reps: [8, 10], cues: [{ text: 'Face down, thumbs up; lift the arms without arching', source: 'standard' }] }),
    ],
  },
  {
    key: 'skillday-frontsplits', type: 'mobility', name: 'Skill Day: Front splits', group: 'Mobility',
    blurb: 'Skill Day focus D.', source: 'r/bodyweightfitness Skill Day',
    drills: [
      presetDrill('Calf stretch', { sets: 2, hold: 30, side: true, cues: [{ text: 'Heel down, knee straight', source: 'standard' }] }),
      presetDrill('Straddle-stance good morning', { sets: 2, reps: [10, 10], cues: [{ text: 'Flat back', source: 'standard' }] }),
      presetDrill('Lunge stretch', { sets: 2, hold: 45, side: true, cues: [{ text: 'Hips square, pelvis tucked', source: 'standard' }] }),
      presetDrill('Couch / wall stretch', { sets: 2, hold: 60, side: true }),
      presetDrill('Long lunge pulses', { sets: 2, reps: [10, 10], side: true, cues: [{ text: 'Small, controlled pulses', source: 'standard' }] }),
      presetDrill('Front split hold', { sets: 2, hold: 45, side: true, cues: [{ text: 'Hips square; blocks under the hands', source: 'standard' }] }),
    ],
  },
  {
    key: 'merrick-five', type: 'mobility', name: 'Tom Merrick’s five', group: 'Mobility',
    blurb: 'The Bodyweight Warrior’s five essentials, daily. Sets and holds are standard values.', source: 'Tom Merrick (Bodyweight Warrior)',
    drills: [
      presetDrill('90/90 hip switches', { sets: 2, reps: [8, 8], cues: ['Lift both knees and lower them to the other side; lean over the front shin for more glute', { text: '3-5 s in each position', source: 'standard' }] }),
      presetDrill('Couch stretch', { sets: 2, hold: 60, side: true, cues: ['Back to a wall, top of the back foot on it; shift forward until shin and thigh are nearly parallel', 'Beginners: hands on the floor, lean over the front knee'] }),
      presetDrill('Deep squat hold', { sets: 2, hold: 60, cues: ['Chest up, back flat; shift and rotate in the bottom; hold something if needed'] }),
      presetDrill('Dead hang', { sets: 2, hold: 45, cues: ['Overhand grip slightly wider than the shoulders; too hard? low bar, feet on the floor'] }),
      presetDrill('Elephant walk', { sets: 2, reps: [10, 10], side: true, cues: ['Grip the toes or shins; knees soft, straighten one at a time, hold a second'] }),
    ],
  },
  {
    key: 'kaz-full', type: 'mobility', name: 'Knee Ability Zero (full flow)', group: 'Mobility',
    blurb: 'Ben Patrick’s bodyweight knee/ankle/hip flow. Mon/Wed/Fri or once a week.', source: 'Knees Over Toes · ATG Zero',
    drills: [
      presetDrill('Backward walk (or sled)', { sets: 1, hold: 600, cues: ['10 minutes; stay on the balls of the feet', { text: 'A switched-off treadmill walked backward works', source: 'standard' }] }),
      presetDrill('Tibialis raise', { sets: 1, reps: [25, 25] }),
      presetDrill('FHL calf raise', { sets: 1, reps: [25, 25] }),
      presetDrill('Tibialis raise (2nd)', { sets: 1, reps: [25, 25] }),
      presetDrill('KOT calf raise', { sets: 1, reps: [25, 25] }),
      presetDrill('Patrick step', { sets: 1, reps: [25, 25] }),
      presetDrill('Zero ATG split squat', { sets: 5, reps: [5, 5] }),
      presetDrill('Elephant walk', { sets: 2, reps: [30, 30] }),
      presetDrill('L-sit (tuck as needed)', { sets: 2, hold: 60 }),
      presetDrill('Couch stretch', { sets: 2, hold: 60, side: true, cues: [{ text: 'Hold not given by the source; 60 s is standard', source: 'standard' }] }),
    ],
  },
  {
    key: 'splits', type: 'mobility', name: 'Attaining the Splits', group: 'Mobility',
    blurb: 'Contract-relax for front and side splits, 2-3×/week with a rest day between.', source: 'phrakture.github.io/attaining-the-splits',
    drills: [
      presetDrill('Front split, left leg forward', { sets: 1, hold: 30, cues: ['~10 s passive, then 3-5 cycles: contract 10 s (full effort by 5 s), relax 2-3 s, sink 4-5 s', 'Final max contraction at end range: start at 30 s, +5 s each session up to 60 s (log that hold here)', 'Square hips, both knees locked, top of the rear foot down; pinch the floor'] }),
      presetDrill('Front split, right leg forward', { sets: 1, hold: 30, cues: ['Same protocol'] }),
      presetDrill('Side split (with a chair)', { sets: 1, hold: 30, cues: ['Same protocol', 'Toes forward, legs straight; tilt the pelvis back with the torso upright or the hips will hurt', 'Hold a chair in front to take some weight; let go of it later'] }),
      presetDrill('Open front split (optional)', { sets: 1, hold: 30, side: true, cues: ['Short on time? This alone covers hamstrings and adductors'] }),
    ],
  },

  // ---------------- GRIP (Free Entry weights) ----------------
  {
    key: 'grip-hangs', type: 'weights', style: 'Free Entry', name: 'Grip: hang ladder', group: 'Grip',
    blurb: 'r/GripTraining bodyweight routine. 3 × 30 s; hit it every set → next level.', source: 'r/GripTraining wiki',
    drills: [
      presetDrill('Bar hang (current level)', { sets: 3, hold: 30, cues: ['Levels: full grip → fingertip → one-handed → fingertip curl → one-handed fingertip (10 s) → one-handed fingertip curl', { text: 'Shoulders engaged, not shrugged', source: 'standard' }] }),
    ],
  },
  {
    key: 'grip-forearm-mass', type: 'weights', style: 'Free Entry', name: 'Grip: forearm mass', group: 'Grip',
    blurb: 'r/GripTraining minimal mass routine, 2-3×/week. Dumbbells or EZ bar.', source: 'r/GripTraining wiki',
    drills: [
      presetDrill('Wrist curls', { sets: 3, reps: [15, 20], res: 'weight', cues: [{ text: 'Forearms on the thighs or a bench', source: 'standard' }] }),
      presetDrill('Reverse wrist curls', { sets: 3, reps: [15, 20], res: 'weight', cues: [{ text: 'Lighter than you expect; slow lowering', source: 'standard' }] }),
      presetDrill('Reverse curls', { sets: 3, reps: [15, 20], res: 'weight', cues: [{ text: 'Overhand grip, elbows still', source: 'standard' }] }),
    ],
  },
  {
    key: 'grip-basic', type: 'weights', style: 'Free Entry', name: 'Grip: r/GripTraining Basic', group: 'Grip',
    blurb: 'David Horne’s beginner routine. Olympic bar and plates (gym).', source: 'r/GripTraining wiki',
    drills: [
      presetDrill('Two-hand plate pinch', { sets: 3, hold: 15, res: 'weight', cues: ['Work gloves protect the skin', { text: 'Smooth sides out; stand tall', source: 'standard' }] }),
      presetDrill('Finger curls (Olympic bar)', { sets: 3, reps: [15, 20], res: 'weight', cues: ['Last set: hold the bar when the curls fail'] }),
      presetDrill('Two-hand wrist curl', { sets: 3, reps: [15, 20], res: 'weight', cues: ['Don’t let the bar roll into the fingertips; thumb under the bar'] }),
      presetDrill('Two-hand reverse wrist curl', { sets: 3, reps: [15, 20], res: 'weight' }),
    ],
  },
  {
    key: 'grip-minimal', type: 'weights', style: 'Free Entry', name: 'Grip: minimal equipment', group: 'Grip',
    blurb: 'r/bodyweightfitness cheat sheet: a door and a towel. Rest days or at a desk.', source: 'r/bodyweightfitness cheat sheet',
    drills: [
      presetDrill('Door pinch', { sets: 1, hold: 30, cues: [{ text: 'Pinch the top edge of an open door, feet on the floor', source: 'standard' }] }),
      presetDrill('Door finger hold (each finger)', { sets: 4, hold: 30, cues: ['30 s each finger'] }),
      presetDrill('Wrist flexion / extension', { sets: 1, reps: [15, 15] }),
      presetDrill('Wrist supination / pronation', { sets: 1, reps: [15, 15] }),
      presetDrill('Wet towel wring', { sets: 1, reps: [3, 3], cues: ['3 times, until dry; both directions'] }),
    ],
  },

  // ---------------- PLYOMETRICS (Free Entry weights) ----------------
  {
    key: 'plyo-1', type: 'weights', style: 'Free Entry', name: 'Plyo 1: landings + pogos', group: 'Plyometrics',
    blurb: 'Phase 1. ~30-40 foot contacts. Before Lower B.', source: '6-Month Plan · Plyometrics',
    drills: [
      presetDrill('Landing drills (box jump up, step down)', { sets: 3, reps: [5, 5], cues: [{ text: 'Soft, quiet landing; hips back; knees over the toes; freeze 1 s', source: 'standard' }] }),
      presetDrill('Pogo hops', { sets: 3, reps: [15, 20], cues: [{ text: 'Balls of the feet, knees nearly straight, as little ground time as possible', source: 'standard' }] }),
    ],
  },
  {
    key: 'plyo-2', type: 'weights', style: 'Free Entry', name: 'Plyo 2: box + broad jumps', group: 'Plyometrics',
    blurb: 'Phase 2. ~40-60 contacts, before Lower A and B.', source: '6-Month Plan · Plyometrics',
    drills: [
      presetDrill('Box jumps (step down)', { sets: 4, reps: [3, 5], cues: [{ text: 'Swing the arms; jump for height; always step down', source: 'standard' }] }),
      presetDrill('Broad jumps (stick, reset)', { sets: 4, reps: [3, 5], cues: [{ text: 'Swing and hinge, drive forward; land hips back and hold', source: 'standard' }] }),
      presetDrill('Pogo hops', { sets: 2, reps: [15, 20] }),
    ],
  },
  {
    key: 'plyo-3', type: 'weights', style: 'Free Entry', name: 'Plyo 3: vertical + single-leg', group: 'Plyometrics',
    blurb: 'Phase 3. ~60-80 contacts.', source: '6-Month Plan · Plyometrics',
    drills: [
      presetDrill('Countermovement jumps (reach a target)', { sets: 4, reps: [3, 5], cues: [{ text: 'Quick dip, full hip extension, reach', source: 'standard' }] }),
      presetDrill('Single-leg hops', { sets: 3, reps: [3, 5], side: true, cues: [{ text: 'Land on the same leg; knee over the foot', source: 'standard' }] }),
      presetDrill('Box jumps (step down)', { sets: 3, reps: [3, 3] }),
    ],
  },
  {
    key: 'plyo-4', type: 'weights', style: 'Free Entry', name: 'Plyo 4: depth + power', group: 'Plyometrics',
    blurb: 'Maintenance, once under ~175 lb. ~80-100 contacts.', source: '6-Month Plan · Plyometrics',
    drills: [
      presetDrill('Depth drops (30-45 cm, stick)', { sets: 3, reps: [3, 5], cues: [{ text: 'Step off, don’t jump off; land athletic and stick', source: 'standard' }] }),
      presetDrill('Depth jumps', { sets: 4, reps: [3, 3], cues: [{ text: 'Floor is hot: rebound as fast as possible; lower the box if contact gets long', source: 'standard' }] }),
      presetDrill('DB jump squats (10-20% BW)', { sets: 3, reps: [5, 5], res: 'weight', cues: [{ text: 'Max intent every rep; land softly', source: 'standard' }] }),
    ],
  },
];

// ---------------- CREATING ----------------
function presetsForType(type) { return WORKOUT_PRESETS.filter(p => p.type === type); }
function workoutPreset(key) { return WORKOUT_PRESETS.find(p => p.key === key) || null; }

function presetCues(d) {
  return (d.cues || []).map(c => typeof c === 'string' ? { text: c, source: 'source' } : { text: c.text, source: c.source || 'source' });
}

function exerciseFromPresetDrill(d) {
  const ex = blankRpExercise();
  const perSide = !!d.side;
  ex.name = d.name + (perSide ? ' (L/R)' : '');
  ex.sets = Math.max(1, (Number(d.sets) || 1) * (perSide ? 2 : 1));
  ex.resType = d.res || 'bodyweight';
  if (d.hold) {
    ex.setType = 'hold';
    ex.holdSec = d.hold;
  } else {
    const [a, b] = d.reps || [8, 12];
    ex.repMin = a; ex.repMax = b;
  }
  ex.cues = presetCues(d);
  if (perSide) ex.perSide = true;
  return ex;
}

function createWorkoutFromPreset(key) {
  const p = workoutPreset(key);
  if (!p) return null;
  const w = createWorkout(p.type, p.style || null);
  w.name = p.name;
  w.presetKey = p.key;
  w.exercises = p.drills.map(exerciseFromPresetDrill);
  // A drill whose exact name is already a library lift links to it straight away, so cues you have
  // written for it show here too (an exact name isn't a guess -- see liftByExactName()). Its shipped
  // cues stay as seeds and only show while that lift has none (see cuesFor() in app-cues.js).
  w.exercises.forEach(ex => { const l = liftByExactName(ex.name); if (l) ex.liftId = l.id; });
  VIEW.builderType = p.type;
  VIEW.builderSelected[p.type] = w.id;
  UI.builderPresetPickerOpen = false;
  UI.builderStylePickerOpen = false;
  saveState();
  render();
  showToast(p.name + ' added');
  return w;
}

// ---------------- PICKER ----------------
function openPresetPicker() { UI.builderPresetPickerOpen = true; UI.builderStylePickerOpen = false; render(); }
function closePresetPicker() { UI.builderPresetPickerOpen = false; render(); }

function renderPresetPicker(type) {
  const list = presetsForType(type);
  const groups = [];
  list.forEach(p => { if (!groups.includes(p.group)) groups.push(p.group); });
  const existing = new Set(STATE.workouts.map(w => w.presetKey).filter(Boolean));
  return `
    <div class="panel">
      <div class="row" style="margin-bottom:8px;">
        <div class="subtle-label" style="margin:0;">ADD FROM A PRESET</div>
        <button class="btn btn-ghost btn-sm" onclick="closePresetPicker()">CANCEL</button>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-bottom:10px;">Makes a normal ${escapeHtml(WORKOUT_TYPE_LABELS[type].toLowerCase())} workout you can edit, rename and put in a phase. Holds use the hold timer; "(L/R)" means one set per side.</div>
      ${groups.map(g => `
        <div class="subtle-label" style="margin:12px 0 6px;">${escapeHtml(g.toUpperCase())}</div>
        <div class="stack">
          ${list.filter(p => p.group === g).map(p => `
            <div class="preset-card">
              <div style="min-width:0;">
                <div style="font-weight:700; font-size:14px;">${escapeHtml(p.name)}${existing.has(p.key) ? ' <span class="preset-have">added</span>' : ''}</div>
                <div style="font-size:11px; color:var(--text-dim); margin-top:2px;">${escapeHtml(p.blurb)}</div>
                <div style="font-size:10px; color:var(--text-faint); margin-top:2px;">${p.drills.length} drills &middot; ${escapeHtml(p.source)}</div>
              </div>
              <button class="btn btn-sm btn-primary" onclick="createWorkoutFromPreset('${p.key}')">ADD</button>
            </div>`).join('')}
        </div>`).join('')}
    </div>`;
}
function presetButton(type) {
  return presetsForType(type).length ? `<button class="btn btn-ghost btn-sm" style="flex:1;" onclick="openPresetPicker()">+ FROM PRESET</button>` : '';
}
