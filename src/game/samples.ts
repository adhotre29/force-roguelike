// 40 original SAMPLE questions written for FORCE (not F=ma questions).
// They exist so the game is playable before real exams are imported, and
// are hidden once playable real questions exist. Answers computed by hand/script.
import type { Question } from './types'
import type { Topic } from './balance'

interface SampleDef { topic: Topic; n: number; text: string; choices: string[]; accepted: string; sol: string; diff: 1|2|3 }
const DEFS: SampleDef[] = [
 {
  "topic": "kinematics",
  "n": 1,
  "text": "SAMPLE. A cart starts from rest and accelerates uniformly at 3 m/s^2 for 4 s. What is its final speed?",
  "choices": [
   "6 m/s",
   "24 m/s",
   "12 m/s",
   "3 m/s",
   "48 m/s"
  ],
  "accepted": "C",
  "sol": "v = at = 3*4 = 12 m/s.",
  "diff": 1
 },
 {
  "topic": "kinematics",
  "n": 2,
  "text": "SAMPLE. A ball is dropped from rest (g = 10 m/s^2). How far does it fall in 3 s?",
  "choices": [
   "22 m",
   "45 m",
   "90 m",
   "11 m",
   "180 m"
  ],
  "accepted": "B",
  "sol": "d = (1/2) g t^2 = 0.5*10*9 = 45 m.",
  "diff": 1
 },
 {
  "topic": "kinematics",
  "n": 3,
  "text": "SAMPLE. A stone is thrown straight up at 20 m/s (g = 10 m/s^2). How long until it returns to the launch height?",
  "choices": [
   "1 s",
   "4 s",
   "0.5 s",
   "2 s",
   "8 s"
  ],
  "accepted": "D",
  "sol": "Up 2 s, down 2 s: total 4 s.",
  "diff": 1
 },
 {
  "topic": "kinematics",
  "n": 4,
  "text": "SAMPLE. A sled speeds up from rest to 10 m/s over 25 m at constant acceleration. What is the acceleration?",
  "choices": [
   "2 m/s^2",
   "1 m/s^2",
   "4 m/s^2",
   "0.5 m/s^2",
   "8 m/s^2"
  ],
  "accepted": "A",
  "sol": "v^2 = 2 a d, so a = 100/50 = 2 m/s^2.",
  "diff": 2
 },
 {
  "topic": "statics",
  "n": 1,
  "text": "SAMPLE. A 6 kg sign hangs from two vertical ropes that share the load equally (g = 10 N/kg). What is the tension in each rope?",
  "choices": [
   "15 N",
   "30 N",
   "60 N",
   "90 N",
   "120 N"
  ],
  "accepted": "B",
  "sol": "Weight 60 N shared by two ropes: 30 N each.",
  "diff": 1
 },
 {
  "topic": "statics",
  "n": 2,
  "text": "SAMPLE. A uniform 4 m plank of weight 80 N rests on supports at its two ends. A 40 N child sits at the center. What is the force from each support?",
  "choices": [
   "40 N",
   "60 N",
   "80 N",
   "100 N",
   "120 N"
  ],
  "accepted": "B",
  "sol": "Total 120 N, symmetric: 60 N each.",
  "diff": 1
 },
 {
  "topic": "statics",
  "n": 3,
  "text": "SAMPLE. A 10 N force acts at 30 degrees above the horizontal. What is its horizontal component?",
  "choices": [
   "5.0 N",
   "8.7 N",
   "10 N",
   "12 N",
   "17 N"
  ],
  "accepted": "B",
  "sol": "10 cos30 = 8.7 N.",
  "diff": 2
 },
 {
  "topic": "statics",
  "n": 4,
  "text": "SAMPLE. A ladder leans on a smooth wall. Which statement about the wall's force on the ladder is correct?",
  "choices": [
   "It is vertical",
   "It is horizontal, away from the wall",
   "It points down the ladder",
   "It is zero",
   "It equals the ladder's weight"
  ],
  "accepted": "B",
  "sol": "A smooth surface exerts only a normal force, horizontal here.",
  "diff": 2
 },
 {
  "topic": "newton",
  "n": 1,
  "text": "SAMPLE. A net force of 12 N acts on a 3 kg block on a frictionless surface. What is its acceleration?",
  "choices": [
   "2 m/s^2",
   "8 m/s^2",
   "4 m/s^2",
   "1 m/s^2",
   "16 m/s^2"
  ],
  "accepted": "C",
  "sol": "a = F/m = 12/3 = 4 m/s^2.",
  "diff": 1
 },
 {
  "topic": "newton",
  "n": 2,
  "text": "SAMPLE. A book rests on a table. The reaction force to the table pushing up on the book is:",
  "choices": [
   "gravity pulling the book down",
   "the book pushing down on the table",
   "friction on the book",
   "the book's weight",
   "nothing, it is balanced"
  ],
  "accepted": "B",
  "sol": "Newton's third law pairs act on different objects.",
  "diff": 1
 },
 {
  "topic": "newton",
  "n": 3,
  "text": "SAMPLE. A 5 kg crate (weight 50 N) slides with kinetic friction coefficient 0.20. What is the friction force?",
  "choices": [
   "5 N",
   "10 N",
   "20 N",
   "2.5 N",
   "40 N"
  ],
  "accepted": "B",
  "sol": "f = mu N = 0.20*50 = 10 N.",
  "diff": 1
 },
 {
  "topic": "newton",
  "n": 4,
  "text": "SAMPLE. Two blocks, 2 kg and 3 kg, are pushed together by a 10 N force on a frictionless floor. What is their acceleration?",
  "choices": [
   "1 m/s^2",
   "2 m/s^2",
   "3.3 m/s^2",
   "5 m/s^2",
   "10 m/s^2"
  ],
  "accepted": "B",
  "sol": "a = 10/(2+3) = 2 m/s^2.",
  "diff": 2
 },
 {
  "topic": "momentum",
  "n": 1,
  "text": "SAMPLE. What is the momentum of a 2 kg ball moving at 6 m/s?",
  "choices": [
   "6 kg m/s",
   "24 kg m/s",
   "3 kg m/s",
   "12 kg m/s",
   "48 kg m/s"
  ],
  "accepted": "D",
  "sol": "p = mv = 12 kg m/s.",
  "diff": 1
 },
 {
  "topic": "momentum",
  "n": 2,
  "text": "SAMPLE. A 1 kg cart at 4 m/s sticks to a stationary 1 kg cart. What is their speed after?",
  "choices": [
   "1 m/s",
   "2 m/s",
   "3 m/s",
   "4 m/s",
   "8 m/s"
  ],
  "accepted": "B",
  "sol": "Momentum 4 shared by 2 kg: 2 m/s.",
  "diff": 1
 },
 {
  "topic": "momentum",
  "n": 3,
  "text": "SAMPLE. A 10 N force acts for 0.5 s. What impulse does it deliver?",
  "choices": [
   "5 N s",
   "2.5 N s",
   "10 N s",
   "1.2 N s",
   "20 N s"
  ],
  "accepted": "A",
  "sol": "J = F t = 5 N s.",
  "diff": 1
 },
 {
  "topic": "momentum",
  "n": 4,
  "text": "SAMPLE. A 3 kg mass at 2 m/s collides elastically head-on with an identical stationary mass. Afterward, the first mass:",
  "choices": [
   "continues at 2 m/s",
   "stops, the other moves at 2 m/s",
   "rebounds at 2 m/s",
   "moves at 1 m/s",
   "sticks and moves at 1 m/s"
  ],
  "accepted": "B",
  "sol": "Equal masses exchange velocities in an elastic head-on collision.",
  "diff": 2
 },
 {
  "topic": "energy",
  "n": 1,
  "text": "SAMPLE. What is the kinetic energy of a 2 kg mass moving at 5 m/s?",
  "choices": [
   "12 J",
   "50 J",
   "25 J",
   "6.2 J",
   "100 J"
  ],
  "accepted": "C",
  "sol": "KE = (1/2) m v^2 = 25 J.",
  "diff": 1
 },
 {
  "topic": "energy",
  "n": 2,
  "text": "SAMPLE. A 1 kg ball falls 5 m (g = 10 m/s^2), starting from rest, no air resistance. Its speed at the bottom is:",
  "choices": [
   "5 m/s",
   "7.1 m/s",
   "10 m/s",
   "14 m/s",
   "50 m/s"
  ],
  "accepted": "C",
  "sol": "mgh = (1/2) m v^2 gives v = sqrt(2*10*5) = 10 m/s.",
  "diff": 1
 },
 {
  "topic": "energy",
  "n": 3,
  "text": "SAMPLE. You push a crate with a steady 20 N force along 3 m in the direction of motion. How much work do you do?",
  "choices": [
   "30 J",
   "60 J",
   "120 J",
   "15 J",
   "240 J"
  ],
  "accepted": "B",
  "sol": "W = F d = 60 J.",
  "diff": 1
 },
 {
  "topic": "energy",
  "n": 4,
  "text": "SAMPLE. A spring (k = 200 N/m) is compressed 0.10 m. How much energy is stored?",
  "choices": [
   "0.5 J",
   "1 J",
   "2 J",
   "10 J",
   "20 J"
  ],
  "accepted": "B",
  "sol": "(1/2) k x^2 = 0.5*200*0.01 = 1 J.",
  "diff": 2
 },
 {
  "topic": "rotation",
  "n": 1,
  "text": "SAMPLE. A 10 N tangential force acts at the rim of a wheel of radius 0.5 m. What torque does it exert?",
  "choices": [
   "2.5 N m",
   "10 N m",
   "1.2 N m",
   "5 N m",
   "20 N m"
  ],
  "accepted": "D",
  "sol": "Torque = F r = 5 N m.",
  "diff": 1
 },
 {
  "topic": "rotation",
  "n": 2,
  "text": "SAMPLE. A solid disk and a hoop of equal mass and radius roll down a ramp from rest. Which reaches the bottom first?",
  "choices": [
   "the hoop",
   "the disk",
   "they tie",
   "the heavier one",
   "neither rolls"
  ],
  "accepted": "B",
  "sol": "The disk has smaller moment of inertia, so more energy goes into translation.",
  "diff": 2
 },
 {
  "topic": "rotation",
  "n": 3,
  "text": "SAMPLE. A wheel spins at 2 revolutions per second. What is its angular speed?",
  "choices": [
   "2 rad/s",
   "13 rad/s",
   "6.3 rad/s",
   "25 rad/s",
   "12 rad/s"
  ],
  "accepted": "B",
  "sol": "omega = 2 pi f = 4 pi rad/s, about 13 rad/s.",
  "diff": 1
 },
 {
  "topic": "rotation",
  "n": 4,
  "text": "SAMPLE. A figure skater pulls her arms in while spinning on frictionless ice. Her angular momentum:",
  "choices": [
   "increases",
   "decreases",
   "stays the same, and she spins faster",
   "stays the same, and she spins slower",
   "becomes zero"
  ],
  "accepted": "C",
  "sol": "No external torque: L constant, smaller I means larger omega.",
  "diff": 2
 },
 {
  "topic": "oscillations",
  "n": 1,
  "text": "SAMPLE. A mass on a spring has period 2 s. What is its frequency?",
  "choices": [
   "0.25 Hz",
   "0.5 Hz",
   "1 Hz",
   "2 Hz",
   "4 Hz"
  ],
  "accepted": "B",
  "sol": "f = 1/T = 0.5 Hz.",
  "diff": 1
 },
 {
  "topic": "oscillations",
  "n": 2,
  "text": "SAMPLE. A pendulum's length is quadrupled. Its period:",
  "choices": [
   "halves",
   "stays the same",
   "doubles",
   "quadruples",
   "increases by sqrt(2)"
  ],
  "accepted": "C",
  "sol": "T is proportional to sqrt(L).",
  "diff": 1
 },
 {
  "topic": "oscillations",
  "n": 3,
  "text": "SAMPLE. For a mass-spring oscillator, doubling the mass (same spring) changes the period by a factor of:",
  "choices": [
   "1/2",
   "1/sqrt(2)",
   "1",
   "sqrt(2)",
   "2"
  ],
  "accepted": "D",
  "sol": "T = 2 pi sqrt(m/k).",
  "diff": 2
 },
 {
  "topic": "oscillations",
  "n": 4,
  "text": "SAMPLE. In simple harmonic motion, the acceleration is greatest when:",
  "choices": [
   "speed is greatest",
   "displacement is greatest",
   "displacement is zero",
   "the mass passes equilibrium",
   "never, it is constant"
  ],
  "accepted": "B",
  "sol": "a = -omega^2 x, largest at maximum displacement.",
  "diff": 2
 },
 {
  "topic": "orbits",
  "n": 1,
  "text": "SAMPLE. A satellite in a circular orbit moves at constant speed. Its acceleration points:",
  "choices": [
   "along its velocity",
   "away from Earth",
   "toward Earth's center",
   "nowhere, it is zero",
   "opposite its velocity"
  ],
  "accepted": "C",
  "sol": "Centripetal acceleration points to the center.",
  "diff": 1
 },
 {
  "topic": "orbits",
  "n": 2,
  "text": "SAMPLE. Kepler's third law says the orbital period squared is proportional to:",
  "choices": [
   "the orbit radius",
   "the radius squared",
   "the radius cubed",
   "the satellite mass",
   "the radius to the fourth"
  ],
  "accepted": "C",
  "sol": "T^2 is proportional to r^3.",
  "diff": 1
 },
 {
  "topic": "orbits",
  "n": 3,
  "text": "SAMPLE. If a satellite's orbital radius doubles, its orbital speed changes by a factor of:",
  "choices": [
   "2",
   "sqrt(2)",
   "1",
   "1/sqrt(2)",
   "1/2"
  ],
  "accepted": "D",
  "sol": "v = sqrt(GM/r).",
  "diff": 2
 },
 {
  "topic": "orbits",
  "n": 4,
  "text": "SAMPLE. Astronauts in orbit feel weightless because:",
  "choices": [
   "there is no gravity in space",
   "they and their ship fall together",
   "the ship shields gravity",
   "they are beyond Earth's pull",
   "their mass becomes zero"
  ],
  "accepted": "B",
  "sol": "Free fall: everything accelerates together.",
  "diff": 2
 },
 {
  "topic": "fluids",
  "n": 1,
  "text": "SAMPLE. What is the gauge pressure 2 m below the surface of water (density 1000 kg/m^3, g = 10 m/s^2)?",
  "choices": [
   "200 Pa",
   "2000 Pa",
   "20000 Pa",
   "200000 Pa",
   "20 Pa"
  ],
  "accepted": "C",
  "sol": "P = rho g h = 1000*10*2 = 20000 Pa.",
  "diff": 1
 },
 {
  "topic": "fluids",
  "n": 2,
  "text": "SAMPLE. A block floats with half its volume submerged. Its density compared with the fluid is:",
  "choices": [
   "twice",
   "equal",
   "half",
   "one quarter",
   "zero"
  ],
  "accepted": "C",
  "sol": "Submerged fraction equals density ratio.",
  "diff": 1
 },
 {
  "topic": "fluids",
  "n": 3,
  "text": "SAMPLE. Water flows from a wide pipe into a narrower pipe. In the narrow section the speed is:",
  "choices": [
   "slower",
   "the same",
   "faster",
   "zero",
   "unrelated to area"
  ],
  "accepted": "C",
  "sol": "Continuity: A v is constant.",
  "diff": 1
 },
 {
  "topic": "fluids",
  "n": 4,
  "text": "SAMPLE. A 0.001 m^3 stone is fully submerged in water (density 1000 kg/m^3, g = 10). The buoyant force is:",
  "choices": [
   "1 N",
   "5 N",
   "10 N",
   "100 N",
   "1000 N"
  ],
  "accepted": "C",
  "sol": "Weight of displaced water: 1 kg * 10 = 10 N.",
  "diff": 2
 },
 {
  "topic": "data",
  "n": 1,
  "text": "SAMPLE. A position-time graph is a straight line with positive slope. The object moves with:",
  "choices": [
   "increasing speed",
   "constant velocity",
   "constant acceleration",
   "decreasing speed",
   "zero velocity"
  ],
  "accepted": "B",
  "sol": "Slope of x-t is velocity; constant slope means constant velocity.",
  "diff": 1
 },
 {
  "topic": "data",
  "n": 2,
  "text": "SAMPLE. Measurements: 2.0, 2.2, 1.8, 2.0 (seconds). The mean is:",
  "choices": [
   "1.8 s",
   "1.9 s",
   "2.0 s",
   "2.1 s",
   "2.2 s"
  ],
  "accepted": "C",
  "sol": "Sum 8.0 over 4 values = 2.0 s.",
  "diff": 1
 },
 {
  "topic": "data",
  "n": 3,
  "text": "SAMPLE. On a velocity-time graph, the area under the curve between two times gives:",
  "choices": [
   "acceleration",
   "distance travelled",
   "force",
   "momentum",
   "energy"
  ],
  "accepted": "B",
  "sol": "Area under v-t is displacement.",
  "diff": 1
 },
 {
  "topic": "data",
  "n": 4,
  "text": "SAMPLE. A quantity scales as the square of length. If length doubles, the quantity grows by a factor of:",
  "choices": [
   "2",
   "3",
   "4",
   "6",
   "8"
  ],
  "accepted": "C",
  "sol": "2^2 = 4.",
  "diff": 2
 }
]

function sampleImage(d: SampleDef): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const wrap = (s: string, n: number) => {
    const words = s.split(' '); const lines: string[] = []; let cur = ''
    for (const w of words) { if ((cur + ' ' + w).trim().length > n) { lines.push(cur.trim()); cur = w } else cur += ' ' + w }
    if (cur.trim()) lines.push(cur.trim())
    return lines
  }
  const lines = wrap(d.text, 62)
  const choiceLines = d.choices.map((c, i) => `${'ABCDE'[i]}. ${c}`)
  const h = 90 + lines.length * 30 + choiceLines.length * 34
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${h}">` +
    `<rect width="100%" height="100%" fill="#fdfdf8"/>` +
    `<text x="36" y="44" font-family="monospace" font-size="19" fill="#b45309">SAMPLE QUESTION — original, not from F=ma</text>` +
    lines.map((l, i) => `<text x="36" y="${92 + i * 30}" font-family="Georgia,serif" font-size="24" fill="#111">${esc(l)}</text>`).join('') +
    choiceLines.map((l, i) => `<text x="56" y="${112 + lines.length * 30 + i * 34}" font-family="Georgia,serif" font-size="23" fill="#111">${esc(l)}</text>`).join('') +
    `</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export const SAMPLE_QUESTIONS: Question[] = DEFS.map((d) => ({
  id: `sample-${d.topic}-${d.n}`,
  examId: 'samples',
  number: d.n,
  topics: [d.topic],
  difficulty: d.diff,
  accepted: [d.accepted as Question['accepted'][number]],
  imageId: sampleImage(d),
  solutionText: d.sol,
  sample: true,
}))
