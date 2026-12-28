# 1000 ways to improve the intro debris

Written after reading `lib/intro/debris.ts`, `shardGeometry.ts`, `shardSprite.ts`, `debrisMotion.ts`, `debrisLight.ts`, `swarm.ts`, `audio/debrisSound.ts` and `tuning.ts`. Nothing has been changed in the code yet.

## What the code does today, and why it probably feels flat

- Every piece is a **flat 2D polygon plate**. There are 12 outline forms (plate, splinter, triangle, bracket, channel, frame, arc, pentagon, hook, gear-tooth plate, crescent, notched bar), but none of them is a recognisable *object*: no nut, bolt, gear or bearing. Pieces read as "scrap metal", not "machine parts".
- Pieces are painted **once into static sprites**. Nothing inside a piece moves (no turning gear, sliding piston, swinging hook).
- All pieces follow **one family of paths**: enter, hang, swirl in with `pull()` at exponent 2.2. Role flags (orbit, reverse, bounce, graze, fly) exist but affect only a handful of pieces.
- Pieces are **independent**. The only interaction is the one-per-piece bump table. Nothing is attached to anything else, nothing sheds, nothing dangles.
- Sound has three voices (thud, tick, ting) chosen by size, so a gear and a plate sound the same.

## How to read this list

- Items are numbered 1–1000 across ten sections (A–J). Each says **what** and **how it would be built**, using the real file and function names where possible.
- "Prop" means a new small sprite-based object with a recognisable mechanical silhouette. "Host" means a prop that rides on an existing shard. "Free" means it flies on its own track.
- New code should use separate seed streams (item 396) so existing shards, tests and screenshots do not move.
- Sections: A fasteners (1–100), B gears, bearings, springs, drive parts (101–200), C electronics, hydraulics, structure (201–300), D tools and compound assemblies (301–400), E motion and physics (401–500), F rendering and lighting (501–600), G effects and camera (601–700), H audio (701–800), I choreography and composition (801–900), J performance, testing, rollout (901–1000).

## If you only do ten things (my recommendation)

1. **Replace about a third of plain plates with recognisable props**: hex nuts, bolts, gears, bearings, springs, washers (A, B). This alone changes the read. Items 1, 10, 101, 121, 151, 31.
2. **Host props on plates and let them pop off** (361–366, 382): gives the "something broke apart" feeling that loose plates cannot.
3. **Make long props fly nose-first and spin about their long axis** (401, 408).
4. **Contact sparks on every bump** (601, 443) and shedding of bolts on a hit (444).
5. **Material-aware sound** (701–709, 759): a bolt should not sound like a plate.
6. **Cylinder and sphere shading** (505, 506): round metal parts need it or they look like cut-out stickers.
7. **A clear scale ladder** (824, 590): a few huge, several large, many tiny.
8. **Hero set-pieces**: the Gearbox Opens (861), the Bearing Avalanche (864), the Cable Snap (866), the Nameplate Final (880).
9. **Assembly order as a story, fasteners last** (802–806).
10. **Separate seed streams and a props table** (394, 396, 921): so it is safe and easy to extend.

---

## A. Fasteners and hardware (1–100)

Every prop here is a small sprite in a new prop bank (same pipeline as `shardSprite.ts`: painted once, one `drawImage` per frame). "Host" means a prop that rides on an existing shard; "free" means it flies on its own track.

### Nuts and bolts
1. **Hex nut, free flyer** — new `PROP.hexNut` sprite: six-sided outline, inner threaded hole painted with concentric ring strokes; flies as a free prop with fast axial spin.
2. **Nut still threaded on a bolt stub** — compound sprite (nut + 4 units of thread); the pair tumbles as one rigid body so it reads as a snapped fastener.
3. **Stripped nut** — hex with one corner rounded off and a bright scrape arc; choose the rounded-corner variant from the hash in `hashU(seed, i, salt)`.
4. **Castle nut** — hex ring with six notches cut into the top; draw notches as dark wedges so it reads at 12 px.
5. **Wing nut** — two flat ears; the ears foreshorten with `fx/fy` from `tilt()` so it flaps like a butterfly as it tumbles.
6. **Nylon-lock nut** — hex with a pale ring on one face; the face flips with `face` sign from `tilt()` so the nylon ring shows only when the piece turns over.
7. **Square nut** — plain square with a bore; cheap prop for the lite tier since the sprite is trivial.
8. **Flange nut** — hex above a round washer face; sprite is two stacked shapes with a lit rim on the flange edge.
9. **Cap (acorn) nut** — domed end seen side-on; paint a specular highlight with `createRadialGradient` offset toward the core.
10. **Hex bolt, full length** — 18-unit shaft with a hex head, painted thread lines every 0.6 unit; spins around its long axis by animating thread-line phase, not by rotating the sprite.
11. **Bolt snapped at the neck** — head plus 3 units of shaft ending in a torn edge from `tearEdge()`; its sibling shaft piece flies off in a different direction.
12. **Bolt snapped mid-shaft** — two matching halves sharing one break profile (same seed), spawned by one tear event so they visibly separate.
13. **Carriage bolt** — domed head with a square neck; used as a rivet-like prop sticking out of a plate.
14. **Eye bolt** — ring head; the ring can catch a dangling cable stub from `ShardGeo.wires`.
15. **U-bolt** — bent rod with two threaded ends; draw with a single thick quadratic path and a bright inner edge.
16. **Stud, threaded both ends** — long thin prop that works as a spinning needle in the far layer.
17. **Anchor bolt with a bent foot** — L-shaped silhouette, reuses the bracket path code with thinner arms.
18. **Lag screw** — coarse thread, tapered tip; thread drawn as slanted strokes so it differs from machine bolts at a glance.
19. **Socket-head cap screw** — cylindrical head with a hex socket; draw the socket as a dark hexagon so it reads when the screw faces camera.
20. **Allen key** — an L-shaped hex wrench; tiny but iconic and cheap to draw, flies with a slow end-over-end flip.

### Screws
21. **Phillips screw, head-on** — circle with a cross recess; used as a face-on prop that appears when `face` is positive.
22. **Slotted screw** — circle with a single slot at a random angle; the slot angle rotates with the piece.
23. **Torx screw** — six-lobed recess; paint with a star path built from six arcs.
24. **Self-tapping screw** — pointed tip and sharp threads; fly point-first along its velocity vector.
25. **Wood screw** — tapered shank with a countersunk head; colour it brass (metal 1).
26. **Set screw** — headless grub screw; so small it works as a bright dot that glints through `glintStrength`.
27. **Stripped screw head** — head with a chewed cross; add scrape arcs and a brighter lit edge.
28. **Screw with a washer under the head** — compound of two sprites; the washer can slide off its shaft mid-flight.
29. **Thumbscrew** — knurled flat head; knurling is a dashed ring stroke via `setLineDash`.
30. **Screw stuck in a shard** — host prop: head sits in a hole already cut by the bolt-hole code, tilted a few degrees.

### Washers and rings
31. **Flat washer** — annulus, even-odd fill; its hole lets the wheel glow show through when it passes in front.
32. **Spring washer (split lock)** — open ring with a gap; the gap rotates with the piece so you can see it is cut.
33. **Star lock washer** — toothed ring; reuse the tooth-plate outline with a hole punched out.
34. **Fender washer** — oversized flat washer; makes a good mid-layer prop since it is large and thin.
35. **Belleville washer** — conical disc; fake the cone with a two-tone radial gradient.
36. **Wave washer** — ring with an undulating edge; sample a sine on the radius when building the path.
37. **Circlip (snap ring)** — C-shaped ring with two lug holes; spring-open animation on spawn by widening the gap with time.
38. **E-clip** — E-shaped retainer; a tiny shape that tumbles quickly and catches the light.
39. **O-ring** — thick dark torus seen as a ring with a soft highlight; rubber colour breaks up the all-metal palette.
40. **Rubber grommet** — soft ring with a flange; matte black with no glint, as contrast.

### Rivets, pins, keys
41. **Pop rivet with the mandrel stem sticking out** — tiny prop with a thin tail; wobble the tail with a short sine.
42. **Solid rivet head** — domed disc that sits on edges marked "original" in `ShardGeo.orig`; extends what the sprite already paints but as a separate prop that can pop out.
43. **Popped rivet** — the same head flying off a shard at the moment of the tear, leaving an empty hole behind.
44. **Cotter pin** — folded wire with a loop at one end; two thin parallel lines and a ring.
45. **Split pin with spread legs** — Y-shaped silhouette; legs spread wider as it tumbles.
46. **Clevis pin** — cylinder with a head and a cross hole; paint a bright cylinder gradient across its width.
47. **Dowel pin** — plain cylinder; scatter as a "dust" prop in the far layer.
48. **Roll pin** — hollow rolled sheet, drawn with a seam line.
49. **Taper pin** — thin wedge; points along velocity.
50. **Woodruff key** — half-moon key; reuses the crescent shape code.
51. **Square key** — small rectangle that slides out of a shaft slot (see the shaft props in part B).
52. **Hitch pin with a spring clip** — pin plus a wire loop, two sprites rigidly linked.
53. **Linchpin** — pin with a swinging ring; the ring lags behind the pin by a delayed angle (pendulum from `rotation()` history).
54. **Shear pin** — pin snapped into two faces with matching breaks; flies as a pair.
55. **Quick-release pin** — pin with a ball detent and a ring handle; the ball catches a glint.
56. **Tapered rivet nut** — hex insert that falls out of a panel hole.
57. **Blind rivet shell** — hollow cup seen from the side; an even-odd fill gives the hollow.
58. **Tubular rivet** — thin hollow cylinder, seen end-on as a ring.
59. **Peened rivet** — flattened mushroom head; brass colour option.
60. **Split rivet** — splayed prongs; reads as a tiny star when face-on.

### Clamps, clips, ties
61. **Hose clamp (worm gear)** — ring band with a small screw housing; band edge shows slot ticks.
62. **P-clip** — rubber-lined clip with an ear and a hole; ear catches the light.
63. **Jubilee clip snapped open** — open band that unrolls as it flies by bending the arc path.
64. **Zip tie, cut** — thin curved strip with a ratchet head; pale plastic colour for variety.
65. **Cable clamp** — U-shaped clip with two lugs; one of the "plate with notch" cousins.
66. **Spring clamp** — two jaws and a coil; the jaws snap open and shut once per tumble.
67. **C-clamp** — C frame with a screw; slow, heavy-looking spin.
68. **Toggle clamp** — lever, link and hook; three linked rigid sprites on a hinge.
69. **Pipe clip** — half-ring with a bolt; a small bracket shape variant.
70. **Bulldog clip** — spring-loaded paper-clip style; unusual silhouette in the swarm.

### Studs, standoffs, inserts
71. **Hex standoff** — hex cylinder with thread; seen side-on as a rectangle with hex edge shading.
72. **Round standoff** — knurled cylinder.
73. **PEM stud** — flat-head stud pressed into sheet; sits as a host prop on a shard face and falls free on tear.
74. **Threaded insert** — brass sleeve; the one yellow accent in a gunmetal cluster.
75. **Heli-coil** — spring-like wire spiral; coilPath from `reactorGeometry.ts` already draws a coil, reuse it.
76. **Cage nut** — square sheet cage with a nut; paint the cage as a bright edged frame.
77. **Rivnut crown** — flange with a bore.
78. **T-nut** — T-shaped plate nut with teeth; small spikes on the back.
79. **Weld nut** — nut with projection tabs; a hex with three small bumps.
80. **Press-fit bushing** — flanged sleeve; seen as two nested rings.

### Locks, tags, hardware bits
81. **Padlock shackle snapped** — U shape with a cut end.
82. **Hinge leaf** — plate with knuckle barrels; a clean mechanical silhouette with three rings along one edge.
83. **Hinge pin with a ball end** — pin plus a sphere highlight.
84. **Latch hook** — hook shape from `FORM.hook` extended with a spring.
85. **Cam lock** — round cylinder with a keyed slot.
86. **Dog clip** — tiny hook clip.
87. **Name plate with stamped serial** — thin plate with 3–4 glyphs painted with `fillText`; the serial can be "GSX-26" to tie into the event.
88. **Warning label strip** — yellow-black hazard stripes on a thin strip; a bright accent that breaks the palette.
89. **Barcode sticker** — white tag with black bars, half peeled; lightweight and funny at close range.
90. **Data-plate with rivets** — plate carrying two rivet props; shows a host-prop relationship.

### Variant systems (apply across all fasteners)
91. **Corrosion states** — each fastener rolls clean / rusty / burnt; draw a rust overlay with the existing oxidation blob code, keyed from the hash.
92. **Thread-damage states** — add mangled thread lines (random strokes cut at an angle) to 30% of bolts.
93. **Colour-coded grades** — bolt head marking dots (grade 8.8, 10.9) as tiny white tick strokes on the head.
94. **Plating** — zinc, black oxide, and gold dichromate tints applied as a multiplier on `metalColors`.
95. **Size classes** — micro (2 u), small (4 u), medium (8 u), large (16 u) props following `pieceScale`'s power law so most fasteners are tiny.
96. **Mirror variants** — flip each sprite horizontally at paint time so one painting yields two silhouettes.
97. **Left-hand thread flair** — thread strokes slant the other way, giving visual variety for free.
98. **Chipped paint on heads** — a few random coloured chips (the event's violet) on bolt heads linking them to the wheel's colour accent.
99. **Oil-stained heads** — dark wet blob with a small specular dot; no motion cost.
100. **Heat-tempered colour** — blue-straw gradient on a few fasteners near the wheel (distance heat from `distanceHeat()`), so props closest to the core look cooked.
## B. Gears, bearings, shafts, springs and drive parts (101–200)

### Gears
101. **Spur gear, full wheel** — 14–24 teeth ring built from the tooth-plate outline logic in `shardGeometry.ts`, closed into a circle with a hub bore; spins at a rate tied to its radius.
102. **Gear with teeth sheared off** — same gear with 3–6 teeth missing in a run; the missing run faces the direction of impact so the damage reads as caused by the blast.
103. **Gear half** — gear cut along a diameter using `clipHalf()` from `swarm.ts`; the two halves separate with `splitGap()`.
104. **Gear segment** — 90° wedge of teeth, a cousin of `FORM.arc`; paints teeth only along the outer rim.
105. **Helical gear** — teeth drawn as slanted bands, with the slant giving a 3D feel as it tumbles.
106. **Bevel gear** — cone-shaped gear seen at an angle; cheat with two concentric tooth rings of different radii.
107. **Worm gear** — long screw-like cylinder with spiral thread lines; phase of lines animates its spin.
108. **Rack segment** — straight run of teeth on a bar; a longer, thinner prop that moves in the "splinter" layer.
109. **Planetary gear set** — sun, three planets and a ring in one sprite; the planets can rotate inside the ring if drawn per frame in the hero version only.
110. **Cluster gear** — two gears of different sizes on one hub; double-silhouette that reads as machinery at once.
111. **Idler gear with a bearing** — gear whose bore holds a bright ring, linking to the bearing props below.
112. **Sprocket** — gear with rounded, hooked teeth; distinct from spur gear by tooth shape.
113. **Ratchet wheel** — asymmetric sawtooth teeth; the asymmetry makes the spin direction obvious.
114. **Pawl** — small hooked lever paired with the ratchet; hangs as a separate piece.
115. **Timing pulley** — gear with a flange on both faces; two thin outer discs show as extra rings.
116. **Gear train pair** — two meshed gears flung out together, meshing visibly for a second then separating; rigid pair sprite with counter-rotating phase.
117. **Mini watch gear** — very small, many teeth, high spin; ideal as a glinting speck in the far layer.
118. **Crown wheel** — gear with teeth on its face; seen edge-on as a thin comb.
119. **Spline hub** — inner star-cut hole; looks like a gear negative.
120. **Gear with a cracked hub** — radial cracks painted with the existing `crackPath` helper that glow via `crackGlow`.

### Bearings
121. **Ball bearing, intact** — two rings with a row of balls; balls drawn as small circles with a highlight each.
122. **Ball bearing, exposed** — outer race broken open so loose balls trail behind; balls become separate micro-props along the same track with slight spread.
123. **Single loose ball** — silver sphere with a radial gradient; rolling-glint prop with high speed.
124. **Roller bearing** — ring of short cylinders; draw as little rectangles.
125. **Needle bearing** — very thin rollers; looks like a dashed ring.
126. **Bearing cage** — ring of pockets without balls; even-odd fill of 8 holes.
127. **Thrust bearing** — flat washer-shaped race with balls on one face; flip reveals the balls (`face` sign).
128. **Bearing race half** — a 180° segment of a ring, shows the inner groove as a lit line.
129. **Pillow block housing** — mounting block with a bearing hole and two bolt holes; hero-weight prop.
130. **Seized bearing** — blackened and welded look; heat colour from `heatColor` on the sprite.
131. **Bushing sleeve** — plain brass tube, end-on ring or side-on rectangle.
132. **Bearing cap with cracked ear** — half-ring with a lug and a bolt hole.
133. **Rolling ball cluster** — 5–7 loose balls that stay roughly together then disperse after a bump (`bumpKick`).
134. **Linear bearing** — cylinder with ball tracks; shows as a long barrel with dotted lines.
135. **Ball joint** — sphere in a socket; a sphere highlight plus a bright seat ring.

### Shafts and axles
136. **Straight shaft with a keyway** — long thin cylinder with a notch; notch visible as a dark slot.
137. **Splined shaft** — fine line pattern along the length; draw as dashes with `setLineDash`.
138. **Bent shaft** — kinked rod; two sprites joined at an angle with a shared tumble.
139. **Snapped shaft** — two halves with a jagged shared break; a pair prop from one tear.
140. **Hollow shaft end-on** — thick ring; appears when the shaft points at the camera.
141. **Axle with a wheel hub** — rod through a disc.
142. **Crankshaft slice** — offset throw with counterweight; irregular silhouette that reads as engine.
143. **Camshaft with lobes** — rod with two egg-shaped lobes.
144. **Drive shaft with a universal joint** — two yokes and a cross; the cross glints.
145. **Threaded rod** — long thin rod with thread dashes; flies as a spear.
146. **Spindle with a collar** — shaft with a clamped ring.
147. **Propeller shaft stub** — tapered end with a nut.
148. **Flexible shaft** — a curve that whips; deform the path with a travelling sine for a snake-like prop.
149. **Torsion bar** — twisted rod with spiral lines.
150. **Push rod** — thin rod with a ball tip.

### Springs
151. **Coil spring, compressed** — dense coil; the sprite is `coilPath` reused at tight pitch.
152. **Coil spring, stretched** — loose coil; the pitch increases as it flies (per frame redraw only for hero ones).
153. **Spring with a hook end** — extension spring with loops on both ends.
154. **Leaf spring** — curved stack of 3 flat leaves; each leaf a different length for the stepped look.
155. **Torsion spring** — coil with two straight legs.
156. **Clock spring** — flat spiral; a strong silhouette that rotates well.
157. **Gas strut** — cylinder with a rod; paint a bright rod half and a dark tube half.
158. **Disc spring stack** — row of Belleville washers; stack of thin ellipses.
159. **Snapped spring** — coil with a straightened broken end.
160. **Spring boing** — on a bump the coil visibly compresses then rebounds, scaling the coil along its axis with a damped sine.

### Chains, belts, cables
161. **Roller chain, 5 links** — chain of links as a rigid bendable polyline; links follow the lead link with a delay (snake behaviour).
162. **Roller chain, long whip** — 12 links trailing from a hosting piece; per-link position uses a lagged `shardAt` sample.
163. **Chain link pair** — two linked ovals, one rotated 90° so it reads as interlocked.
164. **Bike-style chain with a missing pin** — links with one gap.
165. **Drive belt segment** — thick curved strip with rib texture on one face.
166. **Timing belt with teeth** — belt with square teeth on the inside edge; reuses tooth outline.
167. **Frayed belt end** — strip with fibre-like strokes at the break.
168. **V-belt** — trapezoid cross-section seen on its end.
169. **Steel cable, frayed** — braided look with unravelling strands; thin twisting lines that spread at the broken end.
170. **Cable with a crimped ferrule** — cable plus a metal sleeve.
171. **Pulley wheel with a groove** — disc with a rim channel.
172. **Pulley block** — two cheek plates and a wheel; side-on rectangle with a circle.
173. **Hook block** — pulley with a hook hanging; the hook swings by a pendulum angle.
174. **Shackle** — U-shaped pin link.
175. **Turnbuckle** — body with two threaded ends.

### Pistons, cams, linkages
176. **Piston** — cylinder with ring grooves and a pin hole.
177. **Piston ring** — thin open ring with a gap.
178. **Connecting rod** — long bar with a large eye and a small eye; instantly "engine".
179. **Cylinder liner** — tube segment seen as a ring or a half pipe.
180. **Valve with a stem** — mushroom head and a long stem.
181. **Cam follower** — small roller on a rod.
182. **Eccentric cam disc** — off-centre disc with a hole.
183. **Rocker arm** — pivoted lever with a screw adjuster.
184. **Four-bar link** — four rods pinned in a quad; the quad racks and folds as it flies using joint constraints.
185. **Scissor linkage** — X shape that opens and closes over time.
186. **Crank handle** — L-shaped arm with a knob.
187. **Pivot pin lever** — bar with a pin in the middle.
188. **Ratchet strap buckle** — small mechanism part.
189. **Pushrod cap** — domed cup.
190. **Slider block** — small block on a rail.

### Motors, turbines, rotating assemblies
191. **Turbine blade** — curved wedge with a root; many of these in a ring would be a swarm of fins.
192. **Fan blade set** — five-blade hub, rotating visually via blade phase.
193. **Impeller** — curved vanes inside a ring; paint with spiral paths.
194. **Motor rotor slice** — laminated disc with slots (even-odd).
195. **Stator ring with copper windings** — ring plus orange wire lines; ties to `windingPath` from the wheel art.
196. **Brush holder** — small box with a spring.
197. **Commutator segment** — striped cylinder.
198. **Flywheel section** — heavy rim with spokes.
199. **Gyro gimbal ring** — nested rings; two rings rotating on different axes via different `fx/fy` values.
200. **Clutch plate** — friction disc with radial grooves; looks like a record, rotates quickly.
## C. Electronics, wiring, hydraulics, structure and tools (201–300)

### Circuit boards and components
201. **PCB shard with traces** — green or violet board fragment with copper trace lines; draw 6–10 right-angle strokes with a pad dot at each end, inside the broken outline.
202. **PCB with burnt hole** — scorched ring around a blown component; reuse the scorch blob code plus a black centre.
203. **Capacitor, cylindrical** — can with a stripe and a polarity mark; blue/black sleeve for colour.
204. **Capacitor, popped** — top split open with a crown shape; a small puff spawns from the tear via `makeTears`.
205. **Resistor with colour bands** — tiny cylinder with four coloured bands; reads as hardware-store at close range.
206. **Transistor TO-220** — tab with three legs; legs are three thin lines.
207. **IC chip, 8-pin** — black rectangle with notch dot and pins on both sides.
208. **IC chip, QFP** — square chip with pins on four sides; a fine comb along every edge.
209. **Chip with a cracked die** — chip surface shows silver cracks.
210. **Heat sink, finned** — rectangle with fins; fin gaps drawn as evenly spaced dark lines.
211. **Inductor coil** — toroid with copper winding, reusing `windingPath`.
212. **Relay** — box with a coil and a flag; a clear boxy silhouette.
213. **Fuse, glass** — small tube with a snapped filament; the filament glows hot orange.
214. **Fuse cap** — tiny metal end cap.
215. **LED, intact** — dome with two legs; emits a tiny coloured glow (additive pass), a bright dot in the swarm.
216. **LED, flickering** — same but flickers at 12 Hz from a hash so it looks shorted.
217. **Seven-segment display** — rectangle with a few segments still lit as bars.
218. **Potentiometer knob** — knurled circle with a pointer line.
219. **Toggle switch** — lever on a base; the lever angle pops on a bump.
220. **Push button** — round cap on a base.
221. **DIP switch bank** — row of small sliders.
222. **Connector, ribbon** — comb of pins with a flat cable tail.
223. **USB-style connector** — metal shell rectangle with a dark inner tongue.
224. **Barrel jack** — tube with a centre pin.
225. **Terminal block** — box with screw heads and wire slots.
226. **Crystal oscillator** — silver can with a rounded end.
227. **SMD resistor field** — tiny black rectangles with white digits scattered on a small board piece.
228. **Solder blob** — dull silver droplets that look like dust but glint.
229. **Via-stitched board edge** — row of tiny holes along a board edge.
230. **Flex PCB ribbon** — curved orange-gold strip with traces; bends as it flies like a flag.

### Wires and cables
231. **Single wire, red** — curved line with a stripped tip; the tip shows bright copper.
232. **Wire bundle** — 4 wires of different colours sharing a path with small offsets.
233. **Coiled phone-style cable** — spiral line; coilPath reuse at larger pitch.
234. **Wire with a ring terminal** — wire ending in a flat ring lug.
235. **Spade connector** — small fork terminal.
236. **Bullet connector pair** — two cylinders with a shared wire.
237. **Cable with a sheared insulation** — outer jacket peeled back to show inner strands.
238. **Sparking wire end** — wire end that emits 1–3 sparks per second from a tear row (`kind 1`) in `makeTears`.
239. **Wire loom clip** — tiny arch with a fir-tree barb.
240. **Twisted pair** — two lines braided by phase-shifted sines.
241. **Coax end** — concentric rings at the cable end; a ring face-on prop.
242. **Fibre optic strand** — thin pale line with a glowing tip that lights with core colour.
243. **Heat-shrink sleeve** — short black tube with a crinkled end.
244. **Cable tie with a mount** — tie plus a square base.
245. **Power plug blades** — two flat blades on a cut body.
246. **Battery terminal clamp** — lead block with a bolt.
247. **Alligator clip** — jaw-shaped lever; snaps open and closed on a bump.
248. **Banana plug** — rounded plug with a spring slot.
249. **Armoured conduit piece** — flexible metal with ribs.
250. **Broken cable gland** — domed nut on a cable stub.

### Hydraulics, pipes, fluid parts
251. **Pipe section, straight** — tube drawn side-on with a lit upper edge and dark lower edge; open end shows an inner ring.
252. **Pipe elbow** — 90° bent tube from two arcs.
253. **Pipe tee** — T junction.
254. **Flanged pipe end** — ring flange with four bolt holes (even-odd).
255. **Hose segment, ribbed** — curved thick line with cross bands.
256. **Hose with a crimped fitting** — hose plus a metal collar.
257. **Quick-connect coupling** — stepped cylinder with a sleeve.
258. **Valve body** — block with a wheel handle; wheel is a small spoked circle.
259. **Gate valve wheel** — handwheel with 3 spokes, spinning.
260. **Ball valve lever** — flat lever on a cylinder.
261. **Check valve** — brass body with an arrow engraving.
262. **Pressure gauge, cracked** — round dial with a cracked glass face and a needle stuck at max; needle angle fixed.
263. **Gauge needle only** — thin pointer with a hub.
264. **Sight glass** — ring with a shiny disc.
265. **Hydraulic ram** — cylinder with a bright polished rod; the rod end carries a clevis.
266. **Cylinder rod end** — bright chrome tip.
267. **Accumulator sphere** — dull ball with a port.
268. **Filter canister** — cylinder with ribs.
269. **Pump housing half** — scroll-shaped casing with bolt holes.
270. **Nozzle** — cone with a thread ring.
271. **Spray nozzle head** — flat tip with a slit.
272. **Gasket, bolt-hole ring** — flat dark ring with 6–8 bolt holes and a wavy edge, strongly mechanical and cheap (even-odd).
273. **Gasket scrap** — gasket torn into an irregular shape.
274. **Pipe plug** — hex head with a thread.
275. **Drain cock** — small tap lever.

### Structure, frames, brackets
276. **I-beam section** — profile seen end-on as an I; as an addition to the existing `FORM.channel`.
277. **T-bar** — T profile.
278. **Angle iron** — L profile, two flanges with a lit corner.
279. **Box section tube** — hollow rectangle seen end-on.
280. **Lattice truss segment** — a few triangles formed from thin bars; the interior is transparent, making a lacy silhouette.
281. **Gusset plate** — triangular plate with three bolt holes.
282. **Corner bracket with a rib** — L bracket with a stiffener triangle.
283. **U-bracket** — channel with two bolt ears.
284. **Hanger strap** — long strip with punched holes along the length.
285. **Perforated panel** — plate with a regular grid of holes (even-odd), semi-transparent to the glow.
286. **Louvred panel** — plate with slanted slits; slit shading shifts with the tilt.
287. **Honeycomb panel** — hex-patterned panel fragment.
288. **Diamond-plate fragment** — textured tread plate; small diamond ticks.
289. **Corrugated sheet** — wavy lit strips; shading bands across the face.
290. **Door hinge plate** — plate with a barrel edge.
291. **Handrail bracket** — post with a ring.
292. **Bolted flange plate** — disc with a circle of bolts; the bolts are props hosted on the plate.
293. **Weld seam bead** — rough ridge line along a broken edge; extra line drawn on `ShardGeo.broken` edges.
294. **Spot-weld marks** — pairs of small dots in a row.
295. **Rail section** — T-section track with a lit head.
296. **Cable tray piece** — ladder shape with rungs.
297. **Conduit hanger** — arch with a bolt.
298. **Chassis rib** — stamped rib with lightening holes.
299. **Mounting foot** — rubber foot with a stud.
300. **Rack ear** — equipment rack bracket with a slot pattern.

## D. Tools, machine remnants, and how props get onto the stage (301–400)

### Tools and workshop scraps (301–340)
301. **Open-end spanner** — long handle with a forked jaw; flies as a slow, heavy flipper with a bright jaw highlight.
302. **Ring spanner** — handle with a closed 12-point ring.
303. **Socket, deep** — hex-cut cylinder seen end-on or side-on.
304. **Ratchet handle** — head with a gear peek-through plus a long grip.
305. **Screwdriver** — handle with a shaft and flat tip; handle colour from the violet accent.
306. **Hammer head** — block with a claw; heavy, so it spins slowly.
307. **Pliers half** — one jaw and handle; unusual silhouette.
308. **Wire cutter jaw** — angled blade.
309. **Hacksaw blade snippet** — thin strip with fine teeth along one edge.
310. **File** — tapered bar with a cross-hatch pattern.
311. **Drill bit** — spiral flutes drawn as slanted lines; spins fast.
312. **Tap (thread cutter)** — fluted bit with square drive.
313. **Chisel tip** — wedge with a mushroomed head.
314. **Centre punch** — small tapered tool.
315. **Tape measure case** — rounded box with a tape tongue.
316. **Calliper jaw** — thin L with a scale of tick marks.
317. **Micrometer thimble** — barrel with numbers.
318. **Spirit level** — bar with a bubble vial; the vial shows a bright bubble that drifts.
319. **Welding rod stub** — thin rod with a flux coating.
320. **Soldering iron tip** — copper cone with a glowing end (heat from `heatColor`).
321. **Allen key set fan** — several keys splayed from one pivot.
322. **Torque wrench head** — ratchet with a dial.
323. **Grease nipple** — tiny fitting.
324. **Oil can spout** — conical spout on a thin tube.
325. **Wire brush** — block with bristles.
326. **Sanding disc** — round disc with a grit texture.
327. **Cutting disc, shattered** — pie wedges of a fibre disc; reuse the chunk-group wedge code (`makeGroup`).
328. **Grinding wheel chunk** — arc of abrasive with a hole.
329. **Rivet gun nose** — stepped nozzle.
330. **Clamp handle** — T handle with a screw.
331. **Toolbox latch** — flip latch on a plate.
332. **Magnetic pickup rod** — telescopic rod with a magnet tip.
333. **Safety glasses lens** — clear arc with a faint reflection; a rare see-through piece.
334. **Work-glove scrap** — soft shape that flaps; a surprise bit of humour.
335. **Hard-hat shell piece** — curved yellow fragment with a ridge.
336. **Lamp bulb base** — screw cap with broken glass.
337. **Torch (flashlight) lens ring** — ring with a reflector.
338. **Thermos-style flask lid** — domed cap.
339. **Tin can** — cylinder with crushed end.
340. **Funnel** — cone with a spout.

### Instruments, sensors, displays (341–360)
341. **Cracked control panel** — plate with 3 round dials and 2 sliders; one dial needle spins fast on its own phase.
342. **Warning light lens** — red dome that pulses with the heartbeat from `beatTimes()`.
343. **Rotary encoder disc** — slotted disc.
344. **Strain gauge foil** — tiny zig-zag grid.
345. **Thermistor bead** — tiny blob on two wires.
346. **Thermocouple tip** — twisted wire end.
347. **Proximity sensor barrel** — threaded cylinder with a lit face.
348. **Microswitch** — small box with a lever.
349. **Antenna rod** — thin rod with a ball tip; whips with a sine bend.
350. **Satellite-dish dish piece** — shallow dish, drawn as an ellipse with radial ribs.
351. **Camera lens barrel** — rings plus a glass disc with a coloured coating shimmer.
352. **Lens element** — glass disc that flashes as it turns.
353. **Prism** — triangle that splits the glow into a rainbow edge when it passes in front of the wheel.
354. **Mirror shard** — pale reflective piece; reflects the wheel's glow with a bright stripe moving across.
355. **Speaker cone** — ring corrugation.
356. **Microphone grille** — small perforated dome.
357. **Display glass fragment** — dark sheet with a faint cracked-screen pattern and one dead-bright pixel row.
358. **Circuit breaker** — rocker switch in a case.
359. **Dial indicator** — tiny gauge with a bezel.
360. **Nixie tube** — glass tube with an orange glow at one end.

### Compound assemblies (361–400): how several props travel as one
361. **Prop-on-host attachment table** — add `hostOf: Uint16Array` and `hostLocal: Float32Array` (x, y, rot) to a new `PropSet`; a prop's pose is `shardAt(host)` plus the local offset rotated by the host's `rot`, so it rides on the shard for free.
362. **Detach event** — each hosted prop has a `detachAt` second (from a seeded stream); before it the prop follows the host, after it the prop keeps the host's velocity at that instant and flies on its own.
363. **Velocity inheritance** — at detach, sample `shardAt` at t and t−ε to get the host's velocity; the prop continues with it plus a small random kick so detaching feels physical.
364. **Hole left behind** — when a bolt detaches, the host sprite shows a hole; paint host sprites with a second "holes" layer and swap sprites at `detachAt` (two cached bank entries).
365. **Plate with 4 bolts** — one plate shard hosts 4 bolt props at its corners; 1–3 of them pop off over time.
366. **Bracket with its bolt still in it** — bracket form always hosts one bolt, angled out of the hole.
367. **Gear on a shaft** — a compound of gear and shaft that stays rigid (shared pose) so it looks like a sub-assembly.
368. **Gearbox lid** — plate hosting a pattern of 6 bolts in a circle, one gear peeking through a cutout.
369. **Exploded-view assembly** — one assembly (flange + gasket + bolts + nuts) separates in stacked layers: each part offset along the assembly's axis by a time-driven gap, so the first second looks like an exploded technical drawing.
370. **Bolt and nut pair spinning apart** — nut unscrews along the bolt axis (offset grows with time) while both spin.
371. **Cable between two shards** — a wire prop tethered between two hosts; its control point sags and snaps when the distance exceeds a limit.
372. **Chain between two shards** — links fill the gap between two hosts, spacing recomputed per frame.
373. **Hose tangle** — a hose prop with both ends hosted on different shards, forming a long dangling loop.
374. **Linked pair, rotating around a common centre** — two props orbiting each other like a binary; one extra angle parameter in `MO` slot 17.
375. **Piston-in-cylinder** — rod slides in and out of its barrel on a sine so it still pumps while flying.
376. **Door-and-hinge** — panel swings on a hinge prop; hinge angle driven by an eased sine tied to `tilt()`'s phase.
377. **Scissor lift segment** — X linkage that extends as the segment travels outward.
378. **Telescoping tube** — three nested tubes that slide out by 40% during the pull.
379. **Weight on a rope** — a heavy bob swings under a rope prop, a visible pendulum while the host tumbles.
380. **Spool with wire** — wire unwinds off a spool as it flies, trailing a line behind it.
381. **Parachute-like cloth scrap** — flapping fabric shape with a sine edge, to add a soft, non-metal silhouette.
382. **Bolt rain from a plate** — one big plate sheds 6–10 small bolts across 0.6 s via repeated `kind 2` tears (like the molten-shed code in `makeTears`).
383. **Dust of screws** — a burst of 12 tiny screws at a hero impact; shared sprite, random spin.
384. **Hero engine block** — a mega piece drawn as a block with cylinder bores, visible bolts and a pipe stub; one big painted sprite with a few animated extras on top.
385. **Hero gearbox** — a mega piece made from a case plate with a spinning gear showing through a window; the gear is a separate sprite redrawn at 30 fps.
386. **Hero motor** — cylinder with a turning fan on its end.
387. **Hero panel with LEDs** — mega plate with a grid of tiny LED props that flicker at different phases.
388. **Hero bolt** — a single enormous bolt as the "flyby hero" (`FLAG.FLY`), passing across the centre in slow motion with the thread catching light.
389. **Final fragment as a recognisable part** — the last slab becomes an obvious object (a large gear tooth or a nameplate reading the event's name) so the closing beat has a focal point.
390. **Hidden nested prop** — a hollow shard (frame form) with a small bolt inside rattling around its hole.
391. **Matryoshka bursts** — a chunk group breaks into 5 wedges (existing), and each wedge now sheds one tiny prop at the break.
392. **Prop pool per tier** — `full`: 9 prop types; `lite`: 4 types; `minimal`: none; choose type lists in a `PROP_TIERS` table next to `debrisCount`.
393. **Prop budget formula** — props count = round(0.9 × shard count) on full, scaled by area like `debrisCount` so small screens do not clutter.
394. **Prop catalogue as data** — one file `lib/intro/props.ts` listing id, painter, base size, spin class, glint weight, sound voice and tier; adding props then means one table row.
395. **Painter registry** — each prop painter has the signature `(ctx: PaintCtx, o: PaintOptions)` of `paintSprite`, so tests can use the same recording stand-in the sprite tests use.
396. **Shared seed discipline** — props use their own `SEEDS.props` stream and per-index hashes, never the main `rnd` in `makeShards`, so adding props does not move any existing shard (keeps the e2e snapshots stable).
397. **Prop-index offsets** — props indexed from `n` upward in sorting and bump tables so they join `order` without clashing with shard indices.
398. **Draw order** — props sort into the existing back/front lists by layer, so the near layer's props sit in front of the wheel and far props behind.
399. **Replace vs add toggle** — a `DEBRIS.propShare` tuning spec (0–1) decides how many existing shards are replaced by props (mechanical-looking) versus added on top; the panel can set it live.
400. **Fallback to plates** — if a prop's painter throws or the bank is short on memory, the slot falls back to a plain shard so the intro never has an empty hole.
## E. Motion and physics (401–500)

All motion stays a pure function of seed and time (the file's own rule), so scrubbing still works. New per-piece numbers go in `MO` (currently 18, slot 17 is free; raise the stride for more) and new roles use the three free bits in `FLAG` (32, 64, 128).

### Spin and tumble
401. **True axis-of-rotation per prop** — long props (bolts, rods, wrenches) spin about their long axis, so `fx` shrinks and swells instead of the sprite turning in the plane; add `M.AXIS` and feed it to `tilt()`.
402. **Intermediate-axis flip** — a wrench or plate flips suddenly every ~1.2 s (the "Dzhanibekov" effect): add a `flipClock(t)` that eases a 180° turn in 0.15 s, then holds.
403. **Gyroscopic precession** — heavy gears wobble slowly around a cone; add a slow second angle to `rot` with amplitude 0.2 rad.
404. **Spin decays on contact** — after a `bumpKick`, multiply spin by 0.6 for 0.4 s, so hits visibly absorb energy.
405. **Spin inherits from the break** — a chunk from `makeTears` gets spin proportional to its offset from the break line, as real fragments would.
406. **Different spin by mass class** — heavy hero pieces rotate at a quarter the rate of dust; extend `M.SPIN` classes (currently 0.3, 1, 1.7) to 5 classes.
407. **Spin reversal when hit** — on `bumpKick` flip the spin's sign for one of the two partners.
408. **Long props lead with the nose** — prop rotation is blended toward the velocity direction (computed from two `baseAt` samples) by 0–0.7, so arrows fly like arrows while junk tumbles.
409. **Chain/cable whipping** — links trail with a time delay proportional to link index (`shardAt(host, t − k·0.04)`), giving cheap secondary motion with no integration.
410. **Rope tension** — cable between two hosts uses a catenary-like sag that depends on their current distance, vanishing at full stretch.
411. **Pendulum hang** — hook, weight, ring props hang from their host with an angle `θ(t) = A e^(−kt) sin(ωt)` driven by the host's acceleration (finite difference of `shardAt`).
412. **Nutation on the tumble** — add a small second frequency on `ax` and `ay` to avoid a fixed rocking look (the code already adds a 2.3× term; add a third irrational one).
413. **Rolling loose parts** — ball bearings and rings roll along an imaginary floor (the wheel's rim), with `rot` tied to arc length so they roll without slipping.
414. **Bouncing screws** — a small prop hits the rim of the wheel, bounces off it with restitution 0.4, then falls back: extend `FLAG.BOUNCE` with a per-piece restitution value in `M.BOUNCE`.
415. **Bounce chain** — a prop bounces twice with a decaying amplitude (0.08, 0.04 of the rim).
416. **Ricochet off big pieces** — when `detectBumps` finds a prop-hero pair, the small one gets 2× the kick, the hero 0.3×, mimicking mass ratio.
417. **Mass-aware bumps** — `bumpKick` gets `massA/massB` from `size × thickness`, so a bolt hitting a plate barely moves the plate.
418. **Tumble speed from distance to core** — pieces speed their spin up as they near the wheel (like a spiral-in), via `rotation()` taking `e`.
419. **Spin-up by wheel torque** — a subtle global torque: all props near the wheel rotate with the wheel's own direction, which reads as the wheel's field gripping them.
420. **Magnetic alignment near the core** — long props rotate to point radially at the core in the last 20% of the pull (blend toward `slotRot`), so rods and bolts line up like iron filings.

### Paths and trajectories
421. **Parabolic arc for heavy props** — heavy items go out with a gravity-like sag toward one screen side before the pull takes over; add a quadratic offset to `drift()` weighted by mass.
422. **Whipping curve for flexible props** — hoses and cables follow a lagged copy of the host path (see 409).
423. **Overshoot and settle** — props pulled in overshoot their slot by 4% and settle back with a damped sine in the last 0.15 s.
424. **Orbit with elliptical eccentricity** — ORBIT pieces use an ellipse (`rx ≠ ry`) rotated by a seeded angle; orbit lap count varies 0.5–1.5.
425. **Decaying orbit** — orbiting props lose radius with a visible spiral, with the tightening speed linked to their mass.
426. **Slingshot** — a prop passes close to the core, whips around it, and exits before returning; add a REVERSE variant with a larger `M.QA`.
427. **Figure-eight flyby** — a hero prop crosses the centre twice, using two `flyProgress` legs in the FLY path.
428. **Crossing paths** — two heavy props are seeded to cross at the same time on screen, which gives a near-collision and a bump; use a one-off scripted pair in `assignRoles`.
429. **Straight-line missiles** — a handful of rods fly perfectly straight and fast (no swirl, no weave) to contrast with curvy shards; add a `FLAG.STRAIGHT` bit.
430. **Stop-and-go props** — some props pause for 0.2 s mid-flight (the cloud "hangs" during the freeze anyway) then burst on; set `t0` per prop after `freezeEnd()`.
431. **Cascade drop** — props drop in rank order from a ring around the screen like falling dominoes, with a fixed 0.04 s gap per rank.
432. **Edge-hugging path** — one wave of props travels along the screen edge before turning in, forming a frame around the view.
433. **Counter-rotating swirl layers** — the far layer's swirl is opposite to the near layer's, increasing depth (change the sign in `makeShards` for `layer === 0`).
434. **Exit-and-return** — a piece leaves the screen and comes back a second later from the opposite side (needs `a0` to change after a time threshold).
435. **Pulse push** — on each heartbeat beat from `beatTimes()`, props nearer than R get a 2% radial shove outward and ease back, so the cloud breathes with the audio.
436. **Shockwave displacement** — at the first absorption blast, props are pushed along their radial direction by an amount that decays with distance (reuse `recoilAt`'s timing).
437. **Wake of a hero** — props near the flyby hero get a transient sideways shove as the hero passes (distance-based kick from the FLY path).
438. **Gravity wells** — hero pieces apply a weak pull on nearby props, so small ones curve toward big ones when close.
439. **Repulsion between similar props** — two props closer than their summed radius are nudged apart (extends `detectBumps` with a soft separation), preventing overlap clumps.
440. **Stacking order at the rim** — many props arriving together form a shell at the rim in a staggered ring, using radius offsets by rank.

### Collisions and bumps
441. **More than one bump per piece** — raise the "at most one bump per piece" limit to 2 for heavy pieces; extend `BumpTable.of` to a pair of arrays.
442. **Bumps for props only** — a separate smaller radius table for props, so bumps appear between a bolt and a plate.
443. **Bump triggers a spark** — each detected bump emits 3–6 sparks at the contact point (feed `Bump` data into `makeTears` as `kind 3`).
444. **Bump triggers a shed** — a bump on a plate sheds one small prop (a rivet or screw) at the contact point.
445. **Bump flash** — a 2-frame white dot at the contact; reuses `blastWhite`.
446. **Bump sound** — contact tick with a pitch from the sizes (see audio section).
447. **Crunch deformation on bumps** — painted sprites can't deform, but a plate can swap to a "dented" sprite variant (a second cached sprite with a diagonal crease) at `bump.t`.
448. **Impact rings** — a faint expanding ring at a heavy bump, drawn on the back canvas.
449. **Chain bumps** — a bump pushes a neighbour that pushes the next (use `chainNudge` for timing offsets of 0.05 s), producing a visible Newton's-cradle ripple.
450. **Near-miss graze** — props passing within 1.2 radii get a small spin change and a glint but no kick (extend `GRAZE`).
451. **Glancing scrape sparks** — a sparks trail along the contact for 0.15 s when a graze occurs between metal pieces.
452. **Lock-up** — two props that bump can stick together for 0.3 s (shared pose) then separate, like a snag.
453. **Hook-and-snag** — hook-shaped props snag on frames and drag them briefly: an extra offset on the host with a short time window.
454. **Shatter on big hit** — a brittle prop (ceramic, glass, bulb) breaks into 3–5 pieces at its bump using `clipHalf` repeatedly.
455. **Coin-flip bounce** — flat discs (washers, gaskets) flip with a quick 180° `fx` swing after a hit.
456. **Rattle** — a hollow prop containing a loose bolt jitters at 18 Hz for 0.3 s after a bump.
457. **Squash on landing** — props flatten by 6% along the pull axis for 2 frames when absorbed.
458. **Wedge in the wheel gap** — a prop lodges in the rim's gap for 0.1 s before it is swallowed.
459. **Absorption suck-in stretch** — props stretch radially (by `blurStretch`) in the last 10% of the pull, like spaghettification.
460. **Absorption ordering by mass** — heavy props are swallowed last, so you see small hardware vanish first, then big plates, then the hero.

### Stepped / mechanical motion
461. **Gear tick rotation** — ratchet wheels rotate in discrete clicks (quantise `rot` to the tooth pitch with a tiny ease), sounding with a tick.
462. **Clock-like stutter** — a few props rotate with 0.08 s hold-and-jump steps, a stop-motion flavour.
463. **Jammed rotation** — a gear spins, locks, spins again; piecewise `rot` with a hold.
464. **Slipping clutch** — a prop alternately accelerates and slips (spin multiplier oscillates at 3 Hz).
465. **Reciprocating pistons** — piston prop slides along its own axis at 6 Hz while the host flies.
466. **Valve flutter** — valves bounce open/closed at high frequency.
467. **Rotor blur** — spinning fans switch to a translucent disc once their spin passes a threshold.
468. **Winding spring** — springs wind and unwind with a periodic scale along the axis.
469. **Unscrewing** — nuts and bolts translate along their axis proportional to rotation (pitch coupling), looking like genuine unthreading.
470. **Folding arms** — scissors, hinges, toggles open and close with a sine of different phase per prop.
471. **Latch snap** — a toggle prop flips once, with a click, at a seeded second.
472. **Telescoping extension** — extension grows by `smooth(ramp(t, a, b))`.
473. **Gimbal wobble** — nested rings with independent phase.
474. **Cam-driven lever** — a lever oscillates by a cam curve (non-sinusoidal, with dwell).
475. **Escapement tick** — a small pallet fork swings at 5 Hz in a hero clockwork prop.
476. **Wheel on a path** — a wheel prop rolls in a circle in place while moving.
477. **Conveyor piece** — a belt segment with a moving tread texture (phase of stripes).
478. **Rotating label** — a text plate's glyph column slides up and down like a split-flap board.
479. **Flip counter** — numbers on a plate tick over from 000 to the event year.
480. **Radar sweep** — a green arc sweeps across a sensor piece.

### Time shaping
481. **Hang-time variation** — the frozen cloud's duration per wave differs by ±0.05 s so it is not a perfectly flat stop (extend `MOTION.freezeS` per layer).
482. **Micro slow motion on hero impacts** — a global `spinClock`-style warp slows time for 80 ms around the final slab.
483. **Staggered release** — props leave the freeze in an angular sweep (clockwise by `a0`) rather than all at once.
484. **Anticipation shake** — a 60 ms shiver before a heavy prop is pulled (small amplitude noise on `x`, `y`).
485. **Follow-through** — after landing, a spark and ring linger for 0.2 s though the prop is gone.
486. **Beat-locked arrivals** — extend `waveLock` so 30% of props land exactly on beat times, giving a rhythmic drumming landing.
487. **Accelerating metronome** — the gaps between landings shrink as the wave progresses (power curve 0.75 already exists; test 0.6).
488. **Last-second reversal** — one prop pauses at the rim as if refusing, then is yanked in.
489. **Stagger by size** — big ones start earlier (head start of 0.1 s per size class).
490. **Time-of-flight jitter** — ±8% on pull duration per prop, seeded.
491. **Replay scrubbing test** — every new motion has a test that `shardAt(t)` forward and backward give identical poses (extend `tests/intro/` pattern).
492. **Frame-rate independence** — motion uses the timeline second only, never a frame delta; add a lint test that greps for `performance.now` in `lib/intro/props*.ts`.
493. **Scrub-safe randomness** — all flips, snaps, jitters derive from `hashU(seed, i, salt)`, no running RNG.
494. **Time-reversal friendly** — decaying pendulum and damped spring formulas use closed forms in `t` only.
495. **Deterministic collisions** — compute contacts once per screen size (as `bumpsFor` does) and cache by `w,h`.
496. **Resize stability** — cached tables rebuild on resize without moving pieces mid-flight (the code already rebuilds; add a regression test for props).
497. **Tier-stable motion** — lite tier uses the same paths with fewer props, not different paths, so the tiers feel like one scene.
498. **Reduced-motion path** — with `prefers-reduced-motion`, props skip spin, wobble and flip and only translate (already a flag candidate in `quality.ts`).
499. **Pause-friendly** — if the intro is paused, props hold exactly their pose (pure function guarantees this; add a test).
500. **Skip-friendly** — on skip, props jump to the "all absorbed" state without a stray frame, covered by `skip.ts` tests.
## F. Rendering, sprites, materials and lighting (501–600)

Current pipeline: `paintSprite` paints each shard once into a canvas (`createBank`), `debris.ts` draws it with `drawImage`, and `debrisLight.ts` adds glints, crack glow, shadows, shafts, flares, DOF, grain and fringe. Ideas below extend those stages.

### Sprite painting
501. **Prop sprite atlas** — pack all prop sprites into one atlas canvas per tier so the draw loop stays on one texture; build once in `createBank` with a shelf packer.
502. **Two-resolution sprites** — paint each prop at 1× and 2× `ppu` and pick by on-screen size via `ppuFor`, removing blur on hero props and saving memory on dust.
503. **Normal-map faking** — paint a second greyscale "height" canvas per prop; the light pass uses it to place the glint on raised edges, not just outline corners.
504. **Baked ambient occlusion** — darken crevices (thread roots, gear tooth bases) with a soft inner-shadow stroke at paint time.
505. **Cylinder shading** — shafts, pins and bolts get a horizontal gradient (dark–bright–dark) across their width so they read as round.
506. **Sphere shading** — balls and domes use a radial gradient with an off-centre highlight and a rim light.
507. **Anisotropic brushed streaks** — machined faces get streaks along the tangent of the rotation axis (circular on gears, straight on plates); the code paints streaks already, add circular ones for round parts.
508. **Machining marks** — concentric lathe grooves on shaft ends and flanges.
509. **Engraved part numbers** — tiny text with `fillText` on flat faces, at 0.35 alpha, such as "M8×1.25" or "GSX-26"; they only appear on full tier and big pieces.
510. **Painted safety bands** — yellow-and-black or red band on a few parts to introduce colour beyond metal.
511. **Anodised colour set** — blue, gold, red anodised aluminium variants besides violet, for pops of colour (`METALS` gets a few more entries; `METAL_COUNT` grows).
512. **Chrome** — high-contrast two-tone with a horizon line, used on pistons and rods.
513. **Polished brass** — warmer highlights with a small white core.
514. **Rubber** — matte, no highlights, a soft grey edge light only.
515. **Glass** — low alpha body with a bright edge and a diagonal sheen stripe.
516. **Plastic** — saturated flat colour with a soft broad highlight.
517. **Carbon fibre** — twill checker pattern at tiny scale for a few plates.
518. **Wood or phenolic** — brown-orange laminate on a few handles, as warm contrast.
519. **Copper oxide** — green-blue patina patches on copper parts using the existing verdigris tone.
520. **Burnt paint** — blistered paint overlay with dark, bubbly dots.
521. **Weld discoloration** — rainbow heat-tint bands along weld seams.
522. **Fresh break glow** — the existing `freshGlow` extends to props that detach: the hole they leave glows orange and cools in 0.8 s.
523. **Scratch library** — pre-render 6 scratch overlays and stamp them with random rotation, much cheaper than drawing new strokes per piece.
524. **Decal sheet** — stencils for arrows, "DANGER", "HOT", voltage symbols, arrow-warnings; stamp 1–2 per large piece.
525. **Stamped manufacturer marks** — a small circle-and-line logo near an edge.
526. **Embossed ribs** — raised ribs with a highlight on one side and a shadow on the other.
527. **Paint chips revealing metal** — chips on painted pieces expose the lighter base metal in the chip shape.
528. **Dirt gradient from the edges** — soot darkens near broken edges using a blurred stroke clipped to the fill path.
529. **Fingerprint-like oil smudges** — very faint light blotches that add realism to big flat pieces.
530. **Edge wear** — light metal showing along convex edges via a thin lighter stroke with random gaps.

### Lighting and shading at draw time
531. **Core as a dynamic light** — tint each piece's face toward the core's current heat colour in proportion to `distanceHeat`; the code already has `heatRamp`, apply it per prop with a multiply blend.
532. **Rim light facing the core** — the lit-edge system (`bestEdge`) extends to prop outlines by sampling their polygons from a cheap hull.
533. **Specular glint along cylinders** — a moving highlight slides along a bolt as it rotates; position follows `rot` modulo π.
534. **Environment reflection on chrome** — chrome props show a bright band that shifts with rotation, plus a flash when the core pulses.
535. **Self-shadow from the wheel** — props passing behind the wheel's axis from the light direction get a darker half; a simple half-plane gradient.
536. **Cast shadows on the wheel** — use `shadowPose` for props too, with shorter offsets for small ones.
537. **Contact shadow on landing** — a dark spot appears on the wheel face a few frames before a big prop lands.
538. **Soft shadow blur by size** — larger props cast softer shadows (blur radius from `dofBlur`).
539. **Volumetric shafts crossing props** — shafts (`shaftEnvelope`) brighten props they intersect with an additive pass.
540. **Lens flare on hero props** — extend `flareStrength` to any chrome or glass prop above a size threshold.
541. **Bloom on hot parts** — fresh breaks, hot nozzles, filaments get a blurred additive halo, done once into a halo sprite.
542. **Bokeh discs for far props** — extreme far-layer shards blur into hexagonal bokeh discs, selected by `dofBlur`.
543. **Depth fog** — far props fade toward the background colour with distance, an inexpensive tint (`fogAlpha` exists; add per-layer fog).
544. **Rim glow from the violet accent** — a faint violet outline on props within 20 units of the wheel, tying the debris to the event colour.
545. **Chromatic fringe on fast props** — `fringeStrength` already exists; extend to a red/blue offset copy for the fastest ten props.
546. **Film grain tied to speed** — use `grainOffset` with an amplitude that increases with `speedIndex`.
547. **Vignette pulses on big landings** — already in; add a short desaturation pulse to emphasise weight.
548. **Dust motes in shafts** — tiny bright particles drift through the light shafts, parallax-matched.
549. **Heat shimmer around hot props** — a subtle displacement ripple is expensive; fake with a faint repeating light-band sprite behind them.
550. **Light leaks on edges** — a warm flicker when a bright prop passes a screen edge.

### Motion blur and trails
551. **Directional blur sprites** — pre-render 3 blur levels for fast props and select by speed (cheaper than per-frame blur); `blurStretch` already stretches, add the blur sprite swap.
552. **Streak trails for sparks only** — trails reserved for sparks and hot pieces to keep them readable.
553. **Ghost copies (existing ghosts)** — extend `DEBRIS.ghosts` to props with shape-preserving ghosts whose alpha falls per step.
554. **Speed-lines** — thin lines parallel to the velocity of the fastest props, rendered on the back canvas.
555. **Rotational blur arc** — fast spinners (fans, gears, drill bits) get a pie-slice smear instead of ghost copies.
556. **Shutter angle control** — a global `RENDER.shutter` spec scales every blur, so the look is tunable from the panel.
557. **Trail of embers behind hot props** — piggyback on `makeEmbers` with a per-prop emission rate.
558. **Cold vs hot trails** — hot props trail orange, cold ones trail the pale blue of the cool light.
559. **Fading outline trails** — draw the outline only for older ghosts, less costly than a filled sprite.
560. **Contrail from nozzles/pipes** — props with an open end leave a thin gas stream in a straight line.

### Canvas techniques and performance
561. **Offscreen canvas for the prop pass** — draw props into one offscreen layer and composite once with `globalAlpha`, so per-layer alpha costs one draw.
562. **Sort once per frame by layer only** — avoid a full depth sort; `order` already splits back/front, keep that and add buckets.
563. **Batch by sprite** — group identical props (same bank entry) in the draw loop to keep cache locality.
564. **Skip offscreen props** — before `drawImage`, reject props whose bounding circle is outside the viewport.
565. **Integer pixel snapping for tiny props** — avoids shimmer on 2–3 px specks; use `Math.round` on x/y when size < 4 px.
566. **Sub-pixel smoothing for large props** — keep fractional positions for anything large, to avoid jitter.
567. **ImageBitmap sprites** — convert sprites with `createImageBitmap` after painting; cheaper uploads on some browsers.
568. **Lazy painting** — paint sprites during the prelude (before the debris appears) in idle slices, so first frame never stalls.
569. **Sprite cache keyed by (type, metal, variant)** — shared across pieces so 40 bolts share 6 sprites.
570. **Palette-swap at draw time** — multiply tint with `globalCompositeOperation = "multiply"` on a cached grey sprite to vary colours cheaply.
571. **WebGL option for the swarm** — optional instanced WebGL pass for dust and tiny props when the tier is full and the GPU is OK (large project; keep as an experiment).
572. **OffscreenCanvas worker painting** — paint sprites in a worker to avoid main-thread jank.
573. **CSS `will-change` on the canvases** — makes sure the compositor handles them; verify with a Chrome trace.
574. **Resolution scale on slow devices** — render the debris canvas at 0.75 DPR on lite tier via `quality.ts`.
575. **Round draw order stability** — keep equal-depth props in index order to prevent flicker between frames.
576. **Frozen cloud at 30 fps** — `frozenFps` already limits redraws during the hang; apply it to props, which are mostly still then.
577. **Static prop merge** — while frozen, draw all still props once into a cache canvas and blit it, only redrawing moving ones.
578. **Dirty rectangles** — clear and redraw only the region the debris occupies when the hero is not moving.
579. **Adaptive count** — `budgetStep`'s EMA scaling in `swarm.ts` also drops props from the lowest-priority end first.
580. **Memory guard** — cap total sprite canvas pixels (for example 24 MP) and drop to lite sprites above that.

### Colour, grading and style
581. **Palette discipline** — only 3 accent hues beyond metal (violet, hazard yellow, cooked orange), so props add richness without turning to a toy box.
582. **Value structure** — near props brightest, far darkest, hero highest contrast; test with a greyscale screenshot.
583. **Colour temperature split** — cool light from the left, warm from the core, so each prop has two tints.
584. **Desaturate distant props** — layer 0 loses 40% saturation (atmospheric depth).
585. **Mood by timeline** — cool and cold at entry, warmer as the pull begins, near-white at absorption; one global `colourGrade(t)` applied to tints.
586. **Complementary glints** — a cyan spark among orange ones for a pop.
587. **Heat-to-white ramp for all glows** — one ramp function reused by embers, sparks and cracks so they match.
588. **Eye-path design** — arrange brighter props along a spiral path toward the wheel so the eye is led in.
589. **Silhouette readability test** — render every prop as a black shape at 24 px and check it can be told apart (an automated pixel test).
590. **Size contrast** — ensure at least a 10:1 size ratio between the biggest and smallest visible props.
591. **Negative space** — leave a clear cone toward the title area so props do not cover important text (`title.ts` knows the area).
592. **Avoid tangents** — nudge hold positions so no prop's edge touches a screen edge exactly during the freeze.
593. **Rule of odds** — group small props in 3s and 5s when clustering.
594. **Repeat with variation** — three bolts from the same sprite get different rotation, scale 0.9–1.1 and tint, so they read as a family not clones.
595. **Hero gets a unique treatment** — extra rim light, bloom and a larger shadow so the eye knows it is the main piece.
596. **Dark-mode and light-mode safe** — verify against `e2e/intro-light.spec.ts`: props must read on the light background too (darker outline).
597. **High-contrast mode** — an `forced-colors` friendly path that draws bright outlines.
598. **Print/static fallback** — a still poster frame (for no-JS and previews) composed of the best props.
599. **Screenshot gallery** — a script that renders a contact sheet of every prop at 3 scales for review.
600. **Visual regression baselines** — Playwright screenshots of the frozen cloud at t=1.0 on 3 viewports per tier (extend `e2e/intro-render.spec.ts`).
## G. Effects: sparks, fluids, smoke, arcs, camera (601–700)

Hooks that exist: `makeTears` (kinds 0 split, 1 chunk break, 2 molten shed), `sparkDist` / `dropFlight`, `makeEmbers`, `arcs.ts`, `blast.ts`, `camera.ts`, `fx.ts` hit-stop / shake / flash / ring / speed lines.

### Sparks
601. **Tear kind 3: contact sparks** — new `kind 3` rows in `makeTears` fired from each detected bump with direction = tangent of the contact, 4–8 sparks, short life (0.25 s).
602. **Grinding spark fans** — a prop passing close to another sheds a 12-spark fan for 0.2 s (graze flag), wide cone along relative velocity.
603. **Spark colour by metal** — brass gives yellow, steel white-orange, copper greenish-blue flecks; read `metalOf` for the host.
604. **Spark bounce** — a few sparks hit the wheel rim and rebound once with 30% speed (cheap: a reflected second leg in `sparkDist`).
605. **Spark with a tail that forks** — 1 in 8 sparks splits into two after 0.1 s, as steel sparks do.
606. **Spark showers from snapped cables** — each cable snap spawns a 0.6 s sputtering cascade at irregular intervals (Poisson-like times from a hash).
607. **Ricochet spark lines** — thin bright segments (not dots) with length = speed × dt, giving the "tracer" look.
608. **White-hot core, orange tail** — draw each spark with a short white head and an orange tail via two strokes.
609. **Spark light** — each large spark adds a tiny additive glow on nearby props (radius 6 units, 3 frames).
610. **Spark trails dim as they fly** — alpha curve from `dropHeat`.
611. **Gravity-less spark drag** — keep `SPARK_DRAG = 5` but vary per spark ±30% for natural spread.
612. **Fountain from a broken valve** — continuous spark stream for 0.8 s from a fixed local point on a prop.
613. **Welding flash** — blue-white flash with a faint arc at a "weld" prop, 2 frames long.
614. **Static discharge** — thin jagged blue lines flicker between two close props (reuse `arcs.ts` with props as endpoints).
615. **Arc to the wheel** — the closest prop within 24 units fires a short arc to the wheel when heat > `arcThreshold`; `arcMax = 3` limits concurrent arcs.
616. **Arc along a cable** — electric flicker travelling down a hosted cable prop, as a bright segment moving along its path.
617. **Capacitor discharge ring** — popped capacitor emits a small ring and a bright dot.
618. **Short-circuit flash on PCB** — traces glow white for 3 frames in sequence along the trace.
619. **LED burst** — LED props flash brighter just before they are absorbed.
620. **Spark pool recycling** — keep `sparkPool` (40) but prioritise sparks by brightness when over budget.

### Fluids and gases
621. **Oil drip trail** — dark droplets shed by hydraulic props, falling in the direction of "pull" with `dropFlight`.
622. **Hydraulic fluid spray** — amber spray cone from a snapped hose end for 0.4 s, many tiny drops (lite: 6, full: 24).
623. **Coolant green spray** — a second fluid colour to break up orange/violet.
624. **Fuel flash** — an orange-white ignition when a fluid spray crosses a spark: if a spray and spark overlap in time, add a flash of 0.1 s.
625. **Steam puff from a pipe end** — soft white sprite expanding and fading, with a fixed quick pulse rate (3 per second) for 0.5 s.
626. **Smoke wisp trails** — thin grey curves rising from hot props; low alpha, additive off.
627. **Smoke ring** — a donut-shaped puff from a popped canister (draw as an ellipse stroke).
628. **Gas jet thrust** — props with open nozzles are slightly pushed opposite to the jet (adds `kick` along nozzle axis).
629. **Mist halos around hot parts** — soft sprites that fade as parts cool.
630. **Droplet constellation** — a burst of 20 droplets staying near each other as a cluster, flying with a wobble, a nice clean silhouette.
631. **Droplets cling to the wheel** — drops that reach the wheel leave a tiny glowing mark for 0.3 s.
632. **Oil-slick sheen** — a rainbow-tinted blob drifting with the prop on the rear canvas, kept very subtle.
633. **Solder splash** — a small silvery splash from a wire end, with molten tails.
634. **Molten metal drip** — extend `kind 2` molten shed to props over 20 units with a drip pattern (periodic).
635. **Quenching steam** — when a very hot piece meets fluid, a hiss-like steam burst (and sound).
636. **Vapour trail along the path** — soft elongated sprite of fading alpha behind big props, with a width that follows size.
637. **Pressure ring from a ruptured tank** — expanding ring plus a flash and a brief shove of nearby props.
638. **Freeze mist** — cold white fog from "cryo" canisters in the far layer, with a blue tint.
639. **Ink-like dust bloom** — dark soot clouds expanding behind heavy props, drawn as 6 overlapping low-alpha circles.
640. **Water droplet glints** — tiny bright points on wet parts, flickering with `grainOffset`.

### Particles from props
641. **Metal shavings** — thin curls shed from files and drills; curled lines.
642. **Rust flakes** — orange-brown specks falling off old pieces when they bump.
643. **Paint flakes** — coloured chips peeling from painted parts, with a flutter motion (sine on rotation).
644. **Glass shards** — tiny bright triangles from broken lenses and bulbs, with a high-contrast glint.
645. **Plastic crumbs** — pale pieces from cracked housings.
646. **Foam bits** — white-ish bits from insulation.
647. **Wire clippings** — short bright copper segments.
648. **Rubber chunks** — dull dark crumbs that bounce on bumps.
649. **Thread dust** — fine silver sparkle from thread damage.
650. **Screw showers** — a hero bump releases 10–20 tiny screws and bolts at fan angles (see 383).
651. **Bolt heads popping like corks** — a plate hits the rim and bolts shoot out perpendicular to its face.
652. **Washers rolling off a plate** — washers slide off a tilted plate one after another at 0.05 s gaps.
653. **Nuts trickling from a bin shard** — a box-like prop empties a stream of nuts for 0.7 s.
654. **Loose ball bearing stream** — 12 balls pouring out of a broken race in a line.
655. **Gear teeth breaking off** — single teeth detach from a gear on a bump, flying in small arcs (each a tiny prop).
656. **Chain links dropping one by one** — a long chain unzips link by link over 0.5 s.
657. **Springs unwinding into a straight wire** — spring becomes a wire as the coil uncurls (morph the path pitch).
658. **Insulation stripping off wire** — a coloured sleeve slides off a wire.
659. **Heat-shrink popping** — tubing pops off an end with a small puff.
660. **Peeling label** — label sticker curls and drifts away, with a flapping edge.

### Light, flashes and shockwaves
661. **Per-landing micro flash** — each absorption adds a tiny additive flash on the wheel at the landing angle (extend the `notch` glow) scaled by mass.
662. **Landing ripple on the wheel's rim** — an expanding thin ring at the landing angle that fades in 0.25 s.
663. **Hero landing shockwave** — a bigger ring, desaturating vignette and a slight camera punch (`hitScale`, `hitShakePx`).
664. **Chain-reaction flashes** — several landings within 0.1 s produce a combined brighter flash, not separate dim ones, using `capRate`-style grouping.
665. **Pre-flash glint before landing** — props gleam in the final 3 frames, as if catching the wheel's light.
666. **Shadow sweep** — a big prop passing between the core and screen edge briefly dims the screen edge (soft gradient).
667. **God-ray occlusion** — shafts are cut by large props, producing visible gaps.
668. **Strobe moment** — 3 frames of high-contrast black-and-white at the moment of the blast, so the silhouettes of props freeze like a camera flash photo.
669. **Silhouette flash** — all props go solid black for a frame with a bright backdrop (one-frame drama).
670. **Core pulse imprint** — each heartbeat lights props' near edges with a quick white edge-light.
671. **Lightning from the wheel to hero** — thin arcs reaching the hero prop as it approaches.
672. **Heat bloom on absorption** — the wheel's glow lifts by `notchGlow` per landing; extend with mass-based amounts.
673. **Lens streaks** — horizontal anamorphic streaks from the brightest spark for 2 frames.
674. **Distortion ring on blast** — a refraction ring (drawn as a faint bright circle) that pushes props outward visually.
675. **Light flicker as props pass the wheel** — brightness dips when a prop occludes the core.

### Camera and screen treatments
676. **Parallax by layer** — the `LAYERS` parallax values already exist; add a slight camera drift in the freeze so the layers visibly separate.
677. **Dolly in on the hero** — the camera pushes toward the flyby hero as it crosses, using `camera.ts`.
678. **Rack focus** — blur switches from far layer to near layer over 0.4 s using `dofBlur` weights.
679. **Whip-pan** — a 0.15 s lateral camera swing as a heavy piece flies past.
680. **Handheld micro-shake** — 0.4 px of low-frequency shake during the freeze to feel physical (deterministic noise from time).
681. **Impact shake scaled by mass** — shake amplitude = `hitShakePx × mass^0.5`.
682. **Dutch roll on impact** — `hitRollDeg` already exists; scale with the size of the landing prop.
683. **Hit-stop** — `hitStopS` freezes a single frame on the hero landing; also on the biggest prop collision.
684. **Slow-motion tail** — time scale eases to 0.6 for the last 0.3 s of the absorption wave, then recovers.
685. **FOV punch** — a 2% zoom out and back on the final slab.
686. **Chromatic aberration burst** — 3 frames on the blast, aligned with the fringe effect.
687. **Screen-edge dirt** — a faint lens-dirt texture that brightens with strong flashes.
688. **Letterbox squeeze** — thin bars slide in for the hero beat, to feel cinematic (optional, off by default).
689. **Depth-of-field breathing** — focus distance drifts slightly during the freeze.
690. **Camera-attached debris** — one tiny prop sticks to the "lens" and slides, a film-like touch.
691. **Light-leak transitions** — a warm sweep across the frame at the pull start.
692. **Smear frames on hard cuts** — the first frame after the freeze ends shows stretched props (`blurStretch`) to sell the sudden speed.
693. **Vertigo (dolly zoom) on the final slab** — field-of-view and distance change in opposite directions, subtle.
694. **Gravitational lensing look** — props near the core appear stretched tangentially in the last 10%.
695. **Reflections on the wheel** — the wheel's glossy surface shows a faint mirrored image of the nearest big props.
696. **Heat haze on the title** — slight wavy offset on the title text as hot props fly by (if `title.ts` allows).
697. **Camera follows the hero for one beat** — brief tracking shot where the background shears.
698. **Afterimage** — a faint persistence on the brightest sparks for 4 frames.
699. **Exposure ramp** — global brightness dips at the freeze, then rises as the core charges, so the viewer's eyes adjust.
700. **Post-absorption calm** — a 0.2 s empty frame before the title, so the absence of debris is noticeable (matching `finalGapS`).
## H. Audio (701–800)

Existing: `debrisSound.ts` maps each absorption to a voice (`dthud`, `dtick`, `dting`) by weight, pitches it with `body`, caps density with `capRate` (per tenth of a second and per second), and adds reverb via `landingReverb`. `engine.ts` synthesises, so new sounds are recipes (oscillators + noise + envelopes), not sample files.

### New voices per prop family
701. **Nut-on-metal tink** — high, short sine with a fast decay (4 ms attack, 60 ms decay) at 2.4–3.6 kHz; map to hex nuts, washers and small rings.
702. **Bolt clatter** — two quick tinks 30–50 ms apart with a slightly lower second pitch, as a bolt bounces.
703. **Screw skitter** — a rapid 4-click roll of decreasing spacing for small screws.
704. **Washer ring-out** — a thin sine with a long (400 ms) decay plus a slight pitch glide down, as a coin spinning on a table.
705. **Gear tooth ratchet** — series of short clicks at a rate proportional to spin, panned with the gear's x.
706. **Gear grind** — filtered noise with a 120 Hz amplitude modulation, 150 ms, when a gear bumps something.
707. **Bearing ball rattle** — 6–10 tiny ticks at random intervals within 200 ms.
708. **Spring boing** — a sine sweeping 300 → 180 Hz with vibrato and a long tail, on spring bumps.
709. **Chain jingle** — cluster of 5 metallic ticks spaced by a seeded gap, with high-shelf shimmer.
710. **Cable whip crack** — noise burst high-passed at 3 kHz with a 12 ms decay as a cable snaps.
711. **Wire twang** — a plucked-string model (Karplus-Strong style) for thin wires.
712. **Pipe bong** — low sine 180–260 Hz with inharmonic partials and a 700 ms ring, for hollow tubes.
713. **Sheet-metal wobble** — slow-modulated noise with a bandpass sweep, for large thin plates in flight.
714. **Plate clang** — metallic inharmonic partial set (1, 2.76, 5.4, 8.9) with different decays, for mega plates.
715. **Glass tinkle** — high random partials with short decays for lenses and bulbs.
716. **Plastic clack** — short low-mid noise burst with a quick filter close.
717. **Rubber thud** — low sine with a heavy low-pass, no ring.
718. **Hydraulic hiss** — band-passed noise swell over 0.4 s for a leaking hose.
719. **Steam release** — noise with a rising centre frequency then fall, 0.5 s.
720. **Electric zap** — saw wave with a fast downward pitch ramp and a noise crackle layer, for arcs.
721. **Capacitor pop** — a sharp click with a short low thump.
722. **Relay click** — two very short ticks (open and close) 8 ms apart.
723. **Switch flick** — one click with a tiny high ring.
724. **Fuse blow** — a high sine "ping" and a crackle.
725. **Piston thump** — low periodic thumps at the piston's cycle rate.
726. **Fan whoosh** — filtered noise with a periodic amplitude modulation at blade pass rate.
727. **Drill whine** — a rising sine 800–2400 Hz with a gritty overlay when a drill bit flies by.
728. **Wrench clang** — low-mid partials with a heavy transient, for big tools.
729. **Hammer thud** — heavy low hit with some body, fits the hammer head prop.
730. **Magnetic snap** — a sharp click with a short low resonance as a prop attaches to the wheel.

### Spatial and movement audio
731. **Pan from x position** — every prop's moving sound pans using its current screen x, not just the landing angle (the current pan is from `angle`); needs the pose per tick.
732. **Doppler on flybys** — pitch shifts up as the hero approaches and down as it leaves, by `1 + v_radial/c` with a stylised `c`.
733. **Distance low-pass** — far props are duller: cutoff 3 kHz at far, 12 kHz at near.
734. **Distance reverb send** — the far layer sends more to the reverb for depth.
735. **Whoosh by speed** — a noise whoosh for the fastest props with peak at closest approach.
736. **Stereo spread for clusters** — a cluster of balls is spread across ±0.3 of pan, not a single point.
737. **Binaural-ish ITD** — a 0.4 ms delay between the ears for strongly panned sounds on headphones, optional.
738. **Occlusion by the wheel** — props behind the wheel are muffled by a low-pass.
739. **Rattle that follows the prop** — a loop-less rattle whose rate follows the prop's speed.
740. **Fly-by pass-over** — heavy props crossing the centre play a short low rumble that rises and falls.

### Timing and mix
741. **Beat-quantised ticks** — props landing near a beat get nudged by up to 20 ms onto it, aligning the landing sound with the heartbeat (the visual time stays the same).
742. **Rhythmic fills** — in the gaps between hits, add soft ticks of the smallest props to make a roll leading into the final slab.
743. **Rising pitch across the wave** — landing pitches climb a semitone each 4 hits, like a Shepard-style rise, then reset.
744. **Tonal harmony** — tune thuds and tings to the intro's key (pick from `SND` settings), so the pile of hits forms a chord rather than noise.
745. **Voice stealing** — prefer to drop quiet ticks first when polyphony is over a limit (extend `capRate` with a rank).
746. **Ducking** — the music ducks 1.5 dB for each big hit and recovers in 120 ms.
747. **Sidechain from the core** — the core's low drone ducks lightly on big landings so the thud has space.
748. **Limiter headroom** — keep `limiter.ts` threshold with 3 dB spare when many props land together.
749. **Loudness by size** — gain follows `weight` as now, with an extra 15% for hero and 25% for the final slab.
750. **Silence before the final slab** — 150 ms of reduced bed (all ticks off) before the last hit, in step with `finalGapS`.
751. **Tail after the final slab** — a long low rumble and a shimmer that fades over 1.2 s.
752. **Layered hero hit** — three layers: sub boom, metal clang, high shimmer, each with its own envelope.
753. **Noise gate for micro sounds** — skip sounds below −45 dB so the engine isn't spent on inaudible hits.
754. **Sound budget per tier** — full: up to 16 voices a second (existing `clackShardsPerSecond`), lite: 8, minimal: 3.
755. **Pre-rendered cue buffer** — render the 10 most common prop sounds into buffers at the start, play via `AudioBufferSourceNode` (cheaper than synthesising per hit).
756. **Randomised pitch ±3%** — avoid machine-gun repetition when the same sound repeats.
757. **Round-robin variations** — 3 variants per sound chosen by index, not random, to keep scrub-determinism.
758. **Velocity-sensitive brightness** — harder hits add more high-frequency content.
759. **Material-aware timbre** — brass rings warmer (lower partial ratio), titanium brighter, ceramic with a short clicky decay; read from `metalOf`.
760. **Size-aware timbre** — bigger ones get lower fundamentals, using `SND.clackLowHz` and `clackHighHz`.

### Ambience and transitions
761. **Metal groan in the freeze** — a very quiet stress creak (low noise with slow sine modulation) during the hang, as if the cloud is straining.
762. **Wind-up whine** — the core's rising pitch as the pull starts, with a harmonic that tracks the number of props left.
763. **Tick of remaining count** — a soft counter tick at each landing that gets higher as the remaining count shrinks.
764. **Dust hiss** — a faint high noise bed linked to the swarm's `ambientAlpha`.
765. **Debris wind** — broad low-passed noise whose volume follows `speedIndex`.
766. **Sub-bass heartbeat** — on `beatTimes()`; hits push the cloud (see motion 435).
767. **Radio chatter bits** — brief filtered speech-like noise through a broken speaker prop, very subtle and optional.
768. **Alarm blip from a warning light** — a short two-tone beep, locked to the light's pulse.
769. **Servo whirr** — a short pitch-shifting hum from an actuator prop.
770. **Tape-stop effect** — on skip, the sounds pitch down and fade quickly so the cut doesn't click (`skip.ts`).
771. **Reverb size by hero** — hero hits switch to a larger impulse response (`landingReverb` supports a range).
772. **Convolution of a metal hall** — a synthesised impulse response of a big metal room, generated with decaying noise.
773. **Early reflections** — 3 short delays at 12, 19 and 31 ms for a sense of room.
774. **Airy exhale after the last hit** — filtered noise swell tied to `exhaleLow`/`exhaleRest`.
775. **Final low-pass sweep** — everything dims into the title, with a 1.5 kHz cutoff sweeping up.

### Controls, accessibility, tooling for audio
776. **Per-voice volume sliders in the tuning panel** — `DSND` already has `vThudHit` etc.; add voices for each new family.
777. **Solo/mute by prop family** — debug keys to hear only gears, only fasteners, and so on.
778. **Audio preview page** — a dev route that plays each prop sound with its sprite, for review.
779. **Visual sound meter overlay** — debug HUD showing voices and levels.
780. **Mute-aware visuals** — when sound is off, boost sparks and flashes by 10% to keep impact.
781. **Captions** — optional text cues ("metal clatter") for deaf users in a visually hidden live region; ties into `SoundButton`.
782. **Reduced-intensity mode** — caps peak loudness and removes the sharpest transients if `prefers-reduced-motion` is set.
783. **Autoplay-safe start** — props' sounds wait for the audio context to unlock (`controller.ts` handles it; add a test).
784. **Latency compensation** — schedule sounds `outputLatency` ahead so the landings match the visible landing.
785. **Seek-safe scheduling** — all prop cues come from `debrisHitCues`-style pure lists, recomputed from time.
786. **Unit tests for cue lists** — snapshot the first 20 cues (time, name, gain, pan) so changes are visible in review.
787. **Budget test** — assert no more than N cues in any 100 ms window (extends the limiter tests).
788. **Spectrum check script** — an offline render that verifies there is no clipping and that energy sits where expected.
789. **Loudness normalisation** — measure the whole intro with a simple LUFS-like estimate and pin it.
790. **Headphone/speaker presets** — optional EQ tilt to avoid harshness on laptop speakers.
791. **Bluetooth latency note** — the skip button should never wait for audio.
792. **Mono-compatibility check** — sum to mono and make sure hits don't cancel.
793. **Sample-free promise** — keep everything synthesised, so the bundle stays tiny (`scripts/check-intro-budget.ts` already tracks size).
794. **Lazy engine start** — build the prop-sound graph during the prelude, not at first hit, to avoid a glitch.
795. **Voice recycling** — pool oscillator nodes and gain nodes to avoid GC pauses.
796. **Reverb pre-delay by distance** — far props get a longer pre-delay for depth.
797. **Randomised stereo width per hit** — micro-differences between L and R to avoid a flat, sterile image.
798. **Accent hit for each new prop family's first appearance** — the first time a gear lands it gets a slightly longer, clearer sound so the audience learns the vocabulary.
799. **Music-synced arrival of the hero** — the hero's landing aligned to a downbeat or a bar boundary of the score.
800. **Silence is a sound** — keep one clean 100 ms hole in the mix right before the title so the title hit lands harder.
## I. Choreography, story and composition (801–900)

The timeline today: entry ends at 1.0 s, the cloud hangs until `freezeEnd()`, three waves (big, mid, dust) land between 1.6 s and about 2.08 s, a quiet gap of `finalGapS`, then the final slab at 2.3 s. Two mega pieces and one flyby hero. These ideas change what the viewer sees in that time.

### Story and meaning
801. **The wheel is a machine being rebuilt** — the debris are its own parts returning, so every prop should plausibly belong to a wheel (gears, bearings, bolts, windings), not random junk; make the prop catalogue's `belongsTo` flag decide eligibility.
802. **Reassembly order tells a story** — frame first, then bearings, gears, fasteners, and the shell last, like an assembly line in reverse; sort `t1` by a part-class rank inside each wave.
803. **Fasteners last** — the last small hits before the final slab are all bolts and nuts: the final tightening, which pairs with the quiet gap.
804. **A visible "last bolt"** — one bolt is seeded to be the very last small piece, arriving just before the slab, and slows down slightly (a 0.1 s dwell at the rim).
805. **Torque moment** — as the last bolt lands, the wheel gives a tiny clockwise twist (1° rotation of the whole wheel, 0.15 s) like a wrench tightening.
806. **Click of completion** — a precise mechanical latch sound and a thin ring flash mark the moment the wheel is whole.
807. **Name-plate reveal** — the final slab is a nameplate that reads the event name; as it lands, the plate's text is what the title grows from (needs `title.ts` handoff).
808. **Serial number easter egg** — a small plate with the build date `2026-12-25`; readable only if someone pauses.
809. **Blueprint overlay moment** — for 0.4 s during the freeze, thin blueprint lines connect parts to their slots, as an exploded technical drawing, then vanish as the pull begins.
810. **Labels on the hero** — three tiny callout lines with part names ("BEARING 6204", "DRIVE GEAR Z=24") pop up beside the three biggest parts during the freeze.
811. **Counter on screen** — a tiny "parts remaining: 042 → 000" read-out that counts down with landings; ties to the existing LED read-outs and charge panels.
812. **Wheel health bar made of LEDs** — the existing LED ring (`ledStep`) fills as each wave lands, so progress is visible.
813. **Failure first, then success** — the debris starts as an explosion (hence the name "blast") and the audience understands that the pull is time running backwards: add one beat where props are visibly mid-explosion at t=0 and reverse.
814. **Rewind feel** — the first 0.3 s of the pull has props briefly retrace the path they entered by (the REVERSE flag pieces), selling the rewind.
815. **Reverse-explosion hint** — lines of motion streak outward at the very beginning, then flip inward.
816. **Narrative groups** — pieces from the same sub-assembly (gearbox, motor, valve block) enter and land together as a visible group, like families.
817. **Sub-assembly reveal** — as a group lands, it clicks into a recognisable assembled shape for 0.1 s before the final merge.
818. **Hero part introductions** — each of the three heroes has a unique silhouette and personality (heavy block, spinning fan, long rod), introduced one after another during the freeze.
819. **Ensemble and soloist** — the flyby hero is the soloist; others pause their spin for 0.2 s as it crosses, framing it.
820. **Deliberate emptiness** — a hole in the cloud at the screen centre where the title will appear, with props avoiding it during the freeze (`holdMinUnits` is the lower bound; add an upper exclusion).

### Composition of the frozen cloud
821. **Triangular composition** — the three heroes sit at the vertices of a large triangle so the eye moves among them.
822. **Golden spiral placement** — the biggest pieces sit on a logarithmic spiral from the outer corner to the core.
823. **Clusters and voids** — avoid uniform spacing; use blue-noise with clustered regions so it feels like debris, not wallpaper.
824. **Scale ladder** — sizes follow a clear ladder (hero, large, medium, small, dust) with no mushy middle; tune `pieceScale`.
825. **Directional lean** — the whole cloud leans toward the upper-left, as if blown by the blast direction, using a common drift vector.
826. **Foreground framing** — two large dark foreground props at the edges partly out of focus, framing the shot.
827. **Overlap with intent** — allow overlapping of a near prop and a far prop only when the near one is clearly larger.
828. **Alignment of long props** — rods and splinters mostly point away from the blast origin (±25°), giving a radial structure.
829. **Hero shape variety** — one angular, one round, one long; no two of the same family.
830. **Colour accents at the thirds** — a violet-lit piece at one third, a brass piece at another.
831. **Safe margins** — keep every important prop 6% inside the screen edges during the freeze to avoid cropping on odd aspect ratios.
832. **Aspect-ratio-aware layout** — on portrait phones, shift weight to the vertical axis (`a0` bias toward top and bottom rather than the corners) so debris fills the tall screen.
833. **Ultrawide handling** — cap the horizontal spread so props aren't stretched thin over 21:9.
834. **Small-screen simplification** — on phones, show 40% fewer but 25% larger props (`debrisAreaMin` currently only thins them).
835. **Notch/safe-area awareness** — keep hero props away from the camera cut-out zones.
836. **Title overlap test** — automated check that no hero prop overlaps the title's bounding box during the hold (`title.ts` provides bounds).
837. **Reading order of motion** — the first moving objects should be on the left or top (the Western reading direction).
838. **Z-layer clarity** — each layer has a consistent blur and brightness so the depth order is obvious.
839. **Foreground sweep** — one very large, very blurred shape sweeps across the frame in the first second as a depth cue.
840. **Negative-space exits** — leave a few open lanes along which fast props travel with no overlaps.

### Pacing and rhythm
841. **Act structure** — Act 1 (0–1 s) entry, Act 2 (1–1.4 s) the hang, Act 3 (1.4–2.1 s) the pull, Act 4 (2.1–2.3 s) the gap and the slab; write it in `timeline.ts` as named labels so beats can hook to them.
842. **Three waves read as three movements** — big props land in slow, heavy hits; mid in a quick run; dust as a shimmer; make the contrast stronger by changing density per wave.
843. **Syncopation** — offsets of 1/3 beat on part of the mid wave, giving a swing feel.
844. **Crescendo curve** — landing loudness and brightness follow a curve that rises through the waves and peaks just before the gap.
845. **Pause for breath** — a 60 ms drop in activity between waves (props briefly stop landing).
846. **Ratio between the waves** — roughly 10 big : 60 mid : 400 dust to make the first wave feel heavy and the last wave feel like rain.
847. **Rolling climax** — build to the biggest simultaneous landing at 1.95 s (the beat anchor), then thin out.
848. **Fake-out** — one large prop appears to be heading for the core but is swept past by another's wake, landing 0.3 s later than the viewer expects.
849. **Stutter before the slab** — the last small props land at accelerating intervals, then silence.
850. **Overlap of heroes** — the flyby hero crosses while the other two are still hanging, so there's always something moving to watch.
851. **Repeat-and-vary motif** — the same "tick-tick-thud" sequence three times, each slightly bigger.
852. **Reward on replay** — details (name plates, serial numbers, easter eggs) visible only on a second look; the replay button (`replay.ts`) re-runs with a different seed offset, so a new set of props appears.
853. **Seed of the day** — the seed could be derived from the date so the daily intro differs slightly, still deterministic for the day.
854. **Event-themed props** — if the launch event has a theme (say GSX), make a few props spell it: bolt heads arranged as letters, a gear with three spokes forming a logo.
855. **Cultural easter eggs** — a toy-like prop (tiny rubber duck, a wrench with a sticker) once per 1000 runs, seeded.
856. **Holiday variant** — if the date is Dec 25, an easter-egg prop (a bauble-like ball bearing with a red ribbon) can appear, which would fit today's date.
857. **Respectful of seizure risk** — no flash faster than 3 Hz and total flash area limited (`flashPeak`, `flashSeconds` already bounded; add an automated check).
858. **Intensity ramp for first-time vs repeat visitors** — returning visitors get a shorter, calmer version (fewer props) using localStorage, with try/catch.
859. **Skip transitions gracefully** — pressing skip fast-forwards props to their slots in 0.3 s with a quick pitch-up, never a hard cut.
860. **Mobile thermal throttle awareness** — if frame time rises, the choreography reduces ambient props first, never the heroes.

### Specific set-pieces
861. **The Gearbox Opens** — a mega plate swings open on a hinge to show a spinning gear train inside, then slams shut as it is pulled in.
862. **The Falling Toolbox** — a toolbox prop opens mid-flight and ejects 8 tools in a fan, each continuing on its own track.
863. **The Chain Whip** — a long chain whips around the wheel once like a lasso before being absorbed.
864. **The Bearing Avalanche** — a ring of 24 ball bearings spills from a broken race across the lower third and rolls up into the core.
865. **The Spring Launch** — a coiled spring compresses against the rim and shoots a bolt into the core.
866. **The Cable Snap** — a long cable stretches taut between two heroes, snaps with sparks, and both ends whip away.
867. **The Fan Pass** — a large fan spins across the frame, its blades catching light in succession like a strobe.
868. **The Piston Pump** — a row of four pistons pump in sequence (a wave of motion) as they fly along.
869. **The Welding Flash** — two pieces meet, a bright weld arc flares, and they continue as one rigid body.
870. **The Pipe Organ** — five pipes of different lengths fly in a row and ring different notes as they land (audio + visual).
871. **The Gear Rain** — a brief downpour of small gears from the top, all spinning in alternate directions so they appear meshed.
872. **The Screw Swarm** — a school of 30 small screws flies like fish, turning together then splitting around a hero.
873. **The Magnet Pull** — iron-like props snap toward the core in a visible straight line at the last moment, while non-magnetic ones (brass, plastic) float on a moment longer.
874. **The Slow-Motion Bolt** — one bolt flies through the centre in 0.4 s of slow motion, with its threads glinting (the flyby hero as a bolt).
875. **The Shattering Lens** — a lens approaches and shatters into twelve glittering pieces right at the rim.
876. **The Wrench Spin** — a wrench rotates slowly end over end across the entire screen, long enough to read its silhouette.
877. **The Hose Writhe** — a hose with both ends loose writhes in a wave and is sucked in like a noodle.
878. **The LED Constellation** — dozens of tiny LEDs scattered across the screen blink in sequence, connecting into a pattern before absorption.
879. **The Clockwork Hero** — a mega clockwork block with visible escapement, turning gear trains that visibly wind down as it is absorbed.
880. **The Nameplate Final** — the final slab is a worn aluminium nameplate with the event name stamped into it; its bolts pop off as it lands and roll away.
881. **The Last Rivet** — a single rivet lingers in the air after everything else is gone, then is absorbed with a tiny ping.
882. **The Echo** — after the final landing, a faint ghost of the whole assembled cloud appears for 3 frames as an after-image.
883. **The Breath** — after the last hit the wheel dims and brightens once like an inhale, and the title appears on the exhale.
884. **The Dust Settle** — the last dust motes drift in slowly under the title as ambient life.
885. **The Wheel Spins Up** — the wheel begins to rotate faster as the parts return, reaching full speed at the final slab.
886. **The Gap Closes** — a visible seam in the wheel (the "crack" in `setCrack`) closes as the final slab lands.
887. **The Sparks Settle into LEDs** — the final sparks fade and the LED ring lights green/violet in a sweeping chase.
888. **The Signal** — a single clean pulse travels around the wheel's rim from the last landing point, as if the machine is online.
889. **The Pre-title Silence** — 200 ms of nothing, then the title.
890. **The Title Is Built From Debris** — title letters assemble from the last props flying into letter positions (a payoff of the whole sequence; needs a big change in `title.ts`).
891. **Hero swap on replay** — replays choose a different flyby hero from a list of three.
892. **Alternate openings** — 3 seeded choreographies (corner cannon, ring spiral, top-down rain) for variety, selected by seed.
893. **Rare variants** — 1 in 20 runs has a "heavy" cloud with 30% more mega pieces for a surprise.
894. **Director's-cut flag** — a URL flag that turns on every optional effect for demos and recordings.
895. **Cinematic aspect crop** — recordings for social use render a 9:16 cut with composition tuned for vertical.
896. **Teaser frame** — a poster frame at t=1.2 s (best composition) exported as the social card.
897. **Loopable GIF** — a version of the freeze that loops for a header image.
898. **Behind-the-scenes toggle** — a debug overlay naming each prop and its host, useful for the team's review.
899. **Storyboard sheet** — an exported sheet with 12 frames of the intro for sign-off (generated by a Playwright script).
900. **Pitch version** — a 6-second compressed intro with only heroes, for slow connections.
## J. Performance, tiers, determinism, tooling and testing (901–1000)

The project already has tiers (`full`, `lite`, `minimal` in `quality.ts`), an EMA frame budget (`swarm.ts`), a bundle-size script (`scripts/check-intro-budget.ts`), unit tests under `tests/intro/` and Playwright specs under `e2e/`.

### Performance and scaling
901. **Prop count by measured speed, not just tier** — run a 300 ms probe in the prelude, estimate ms per prop, and pick a count that holds 55 fps; store the result in the quality object.
902. **Priority-ranked culling** — each prop has a priority (hero 100, large 60, glints 40, dust 10); the budget drops lowest first, never the heroes.
903. **Typed-array prop tables** — props use struct-of-arrays like `Shards`, no per-frame object creation.
904. **Zero allocation in the frame loop** — pose out-parameters (`newPose`) reused; add a test that counts allocations using a spy on `newPose`.
905. **Pool of path objects** — `Path2D` objects built once per sprite, not per frame.
906. **Sprite bank memory report** — log total sprite pixels in dev, warn above 20 MP.
907. **Limit hero sprites to 2× ppu** — and everything else to 1× so the memory stays flat.
908. **Cheaper lite painter** — the `lite` detail path skips oxidation, brushed streaks and engravings (already partly in `paintSprite`); define exactly what each prop's lite painter drops.
909. **Shared sprites for dust** — all dust shares 3 sprites, only tint differs.
910. **Frame-skipping of tiny effects** — sparks under 2 px update at 30 Hz.
911. **Early-out for finished props** — props past `t1` are removed from the loop through a compacting pass once per second.
912. **Spatial hash for bumps** — the O(n²) scan in `bumpsFor` becomes a grid scan when prop counts rise past 100; do it only at table-build time.
913. **Table build in idle time** — build bump tables in `requestIdleCallback` chunks during the prelude, with a deterministic result regardless of chunking.
914. **Resize debounce** — rebuild geometry-dependent tables 150 ms after the last resize event.
915. **Visibility pause** — when the tab is hidden, stop drawing and hold the timeline (`clock.ts` presumably does; add a prop test).
916. **Battery saver** — if `navigator.getBattery` reports low battery and not charging, start in lite mode (feature-detected).
917. **Data saver** — respect `navigator.connection.saveData` by skipping optional sprites.
918. **Reduced-motion handling** — covered in 498; add a visual test.
919. **Low-memory devices** — `navigator.deviceMemory <= 2` starts on lite.
920. **GPU hint** — prefer `desynchronized: true` canvas contexts where supported.

### Determinism and correctness
921. **Seed stream registry** — add `SEEDS.props`, `SEEDS.propMotion`, `SEEDS.propFx` in `rng.ts` so streams cannot collide.
922. **Golden tables** — snapshot the first 20 values of each stream in a unit test, so any accidental reorder is flagged.
923. **Pose purity test** — `propAt(t)` called twice returns identical numbers; called in reverse order returns identical numbers.
924. **Scrub fuzz test** — random timeline seeks over 1000 iterations never throw and never produce NaN.
925. **NaN guards at draw** — skip drawing if any pose value is not finite, and count occurrences in dev.
926. **Bounds test** — all prop positions at all times stay within 3 screen diagonals (no runaway values).
927. **Monotone absorption** — `t1` is strictly after `t0` plus a minimum (0.3 s) for every prop, tested.
928. **Final slab invariants** — one and only one `final`, lands last, after the gap; extend the existing tests to props.
929. **Count invariants per tier** — count within the budget for each tier on 3 viewport sizes.
930. **No overlap with title** — geometry test using `title.ts` bounds at t=hold.
931. **Resize invariants** — after resizing, hero positions scale proportionally (tolerance 1%).
932. **Tier-to-tier consistency** — props shared by lite and full have the same paths.
933. **Unit tests for each painter** — using the recording stand-in `PaintCtx`, assert that painters call `fill` or `stroke` and stay inside `ext`.
934. **Extent test** — every prop's drawn pixels stay inside its declared `extent` (sprite not clipped), by rendering to a headless canvas in the test.
935. **Silhouette uniqueness test** — compute a downscaled mask of each prop; assert pairwise IoU < 0.8 so that props are distinguishable.
936. **Even-odd hole test** — props that declare holes must have at least 3% transparent pixels in the hole region.
937. **Serialization-stable catalogue** — `props.ts` exports a JSON-able table; a test checks ids are unique and stable.
938. **Type-safe prop ids** — `PropId` is a union derived from the table, so using an unknown id is a compile error.
939. **Fallback test** — force a painter to throw; ensure the intro still completes and logs once.
940. **Lint rule** — forbid `Math.random` and `Date.now` in `lib/intro/**` through ESLint `no-restricted-properties`.

### Tooling and tuning
941. **Tuning-panel group for props** — add `PROP_SPECS` in `tuning.ts` (count, share, size bias, spin bias, hero rarity), with the same `TuningSpec` ranges the panel already reads.
942. **Live prop catalogue viewer** — a dev page listing every prop at 1×, 3×, 8× with its metal variants and silhouette test.
943. **Freeze-frame scrubber** — a dev slider to scrub the timeline and watch props at any second (the pure functions allow it).
944. **Per-prop inspector** — click a prop to see host, role flags, `t0`, `t1`, mass and the sounds mapped to it.
945. **A/B toggle** — hold a key to switch between old plates-only debris and the new props for quick comparison.
946. **Seed picker** — `?seed=` URL parameter to reproduce a look (the `SEEDS` already exist).
947. **Screenshot grid command** — `npm run intro:shots` renders 12 times × 3 sizes and writes them to a folder.
948. **Budget script update** — `check-intro-budget.ts` gets a new line for props code size, with a ceiling.
949. **Bundle splitting** — load prop painters in a separate chunk after first paint of the prelude (dynamic import in `loader.ts`).
950. **Tree-shakable painters** — one export per painter so unused ones drop out of lite builds.
951. **Documentation page** — `docs/` file describing how to add a prop in 6 steps (painter, table row, sound, tier, test, tuning).
952. **PR checklist** — items for new props: silhouette test, sound mapped, tier assignment, budget ok.
953. **Performance trace recipe** — a documented Chrome DevTools recording procedure and the target numbers (e.g. p95 frame < 14 ms on a mid laptop).
954. **Frame-time overlay** — dev overlay with per-stage timings (sprites, lights, swarm, props).
955. **Counter of drawn props** — HUD number to verify the count per tier.
956. **Telemetry (privacy-safe)** — optional anonymous record of tier chosen and average fps, never any personal data, for tuning thresholds.
957. **Feature flags** — each prop family can be switched off with a query flag (`?props=-gears,-springs`) for debugging.
958. **Hot reload of tuning** — live apply of spec changes in dev without a restart (the panel already exists; confirm that props respond).
959. **Playwright smoke for props** — an e2e that plays the intro, asserts canvases exist, no console errors, and the title appears.
960. **Visual diff thresholds** — allow 0.2% pixel difference for sprite anti-aliasing noise.

### Accessibility, safety and fallbacks
961. **No-JS poster** — a static image of the best frame as the page background, shown before canvases start.
962. **Reduced-motion static composition** — a still composition of the assembled wheel with a short fade, no flying parts.
963. **Screen-reader description** — a visually hidden sentence describing the intro ("Mechanical parts fly into a glowing wheel"), set once, and the skip button labelled.
964. **Skip is always available** — focusable, visible within 300 ms, and does not depend on audio.
965. **Focus management** — after the intro ends, focus moves to the main content start.
966. **Flash safety** — total luminance changes comply with WCAG 2.3.1 (three flashes per second); automated sampling of the canvas luminance in an e2e check.
967. **Contrast of read-outs** — any text on the debris (counters, labels) has at least 4.5:1 contrast against its backing.
968. **Colour-blind safe accents** — heat colours differ in luminance as well as hue.
969. **Touch devices** — tap to skip, but ignore accidental taps in the first 600 ms.
970. **Keyboard** — Escape or Space skips; documented in the skip hint.
971. **Tab backgrounding** — audio pauses with the tab, and resumes in sync (clock-based).
972. **Error boundary** — if the intro throws, remove the canvases and show the page, so a bug can never block content (`lifecycle.ts` can own it).
973. **Timeout guard** — if the intro has not finished by 20 s (`INTRO_SECONDS` is 17), force-complete.
974. **Memory cleanup** — dispose sprites, bitmaps and audio nodes at the end; `removeSwarmCanvases` already exists for the swarm, add props.
975. **Hot-path try/catch avoidance** — no try/catch in the frame loop, validation happens at build time.
976. **Safari quirks list** — `OffscreenCanvas`, `createImageBitmap` options, canvas filter support; guard each with feature detection.
977. **Firefox quirks list** — `ctx.filter` and blur performance; fall back to pre-blurred sprites.
978. **Low-end Android check** — test with 4× CPU throttle and Fast 3G profiles in Playwright's Chromium to confirm lite mode engages.
979. **iOS low-power mode** — treat as lite when frame rate is capped at 30.
980. **High-DPI cap** — DPR above 2 is capped to 2 for debris canvases.

### Delivery and rollout
981. **Staged rollout** — ship props behind a flag at 10% then 50% then 100%, with fps compared.
982. **Kill switch** — a remote-config or env flag to turn off props if a regression shows up on launch day.
983. **Launch-day freeze** — a date after which only fixes are allowed, with a tagged known-good build.
984. **CDN cache headers** — sprites generated at runtime need no cache, but the chunk for painters uses long-lived hashed filenames.
985. **Preload hint** — `<link rel="modulepreload">` for the prop chunk when the page loads.
986. **Warm-up on idle** — if the intro is not shown immediately (user returns later), warm sprites in idle time.
987. **Test on real devices list** — a short table: low Android, mid iPhone, 2019 laptop, 4K desktop, with measured numbers.
988. **Rollback plan** — the old plate-only debris stays selectable by a constant until launch has passed.
989. **Changelog** — each prop family addition logged with a screenshot.
990. **Review rubric** — five questions: does it read at a glance, does it belong to the wheel, does it sound right, is it cheap, is it deterministic?
991. **Prioritised build order** — ship in 4 slices: (1) fasteners and gears as hosted and free props, (2) physics and bumps, (3) sparks and sound, (4) set-pieces and polish; each slice is shippable alone.
992. **First slice scope** — items 1–20, 101–120, 361–366, 392–400, 601–603, 701–707, 921–923; roughly three days of work and enough to judge the direction.
993. **Second slice scope** — motion ideas 401–420, 441–452, plus the sprite upgrades 503–507 and 531–536.
994. **Third slice scope** — effects 604–620, 641–660, audio 731–745.
995. **Fourth slice scope** — set-pieces 861–890, camera 676–700, tooling 941–960.
996. **Success metric: first-look read** — in a five-user test, at least 4 out of 5 name "gears, bolts, machine parts" within 3 seconds of the freeze.
997. **Success metric: frame time** — p95 under 14 ms on a mid laptop for full tier, 20 ms on lite.
998. **Success metric: bundle size** — added code under 30 KB gzipped, enforced by `check-intro-budget.ts`.
999. **Success metric: no regressions** — all existing `tests/intro` and `e2e/intro-*` specs pass untouched, because prop streams are separate (item 396).
1000. **Stop condition** — if after slice 2 the debris still reads as "random plates", stop adding props and rework silhouette contrast, scale ladder and lighting (items 503–507, 582, 590) instead of adding more parts.

---

## Slice 1 done

Built in `lib/intro/props.ts` (table, painters, prop set, pose, sprite bank), wired into `createDebris` in `debris.ts`, tuned by `DEBRIS.propShare / propLiteShare / propHostShare / propScale / propHostScale / propKickUnits / propNose`, seeded by `SEEDS.props / propMotion / propFx` (`rng.ts`), tested in `tests/intro/props.test.ts`.

- Items 1, 4, 10, 11 (broken-tip variant), 21, 22, 31, 32 (fasteners and washers); 101, 102, 113 (gears: spur, sheared, ratchet wheel); 121, 123 (ball bearing, loose ball); 151, 152, 153 (compressed and stretched coil springs, hook loops on the stretched one).
- Items 361, 362, 363, 365 (several props can share a host), 366 (every bracket shard hosts a bolt); 364 (hole left behind) is not done.
- Items 392 (tier pools: 14 types full, 4 lite, none on minimal), 393 (count = share x shard count, so area-scaled), 394, 395, 396, 397 (props have their own order and tables), 398, 400 (a painter that throws skips only that prop; no plate fallback is drawn), 401 and 408 (long props lean to their heading and roll about their long axis), 921, 922, 923.
- Not done in this slice: 399 (replace-versus-add toggle; props are always added), props in the light layer, sound, bump and spark contacts, the rest of A and B.

---

## Slice 2 done

New files: `lib/intro/propPaint.ts` (all painters, shading helpers, anodised metals), `propMotion.ts` (closed-form motion and the contact finder), `propLight.ts` (heat wash and shadow law). `props.ts` keeps the table, the set and `propState`; `debris.ts` holds `propContactsFor` and the draw loop. Tests: `tests/intro/propsMotion.test.ts` (new), `props.test.ts` (prop-table pin re-pinned; the shard golden is untouched).

Done:
- 364 (hole left behind): a shared dark hole sprite stamped at the host-local spot after detach, for as long as the host is on screen. This replaces the "second cached host sprite" idea with an overlay; same look, no second sprite per shard. It is drawn with the props, so a shard lying over its host would also be covered by the hole (rare).
- Props 11 new rows (roller bearing, bearing race half, hex standoff, rivet head, popped rivet, cotter pin, circlip, O-ring, eye bolt, wing nut, rigid chain-link pair): all full tier, so lite keeps its four.
- Motion: 401 (verified: `fy` swells and shrinks about the long axis), 402, 404, 413, 414, 415, 416 (prop side only), 420, 423, 429, 435, 457, 459, 460, 469, 493, 494.
- Bumps: 442 (separate `PROP_BUMP_R` table and `propContactsFor`; the shard `BumpTable` is not touched), 450 (graze: small spin change and a lighter-blend flash).
- Painting: 504, 505, 506, 507, 508, 511 (metal ids 6, 7, 8 for props only; `metalOf`, `METALS` and `METAL_COUNT` unchanged), 531 (warm companion sprite blended by `propHeat`, from `distanceHeat`), 533, 536 (silhouette at half size, offset by the `shadowPose` law, shorter for small props), 594 (partly: every prop already has its own rotation, scale and metal from separate hashes; no extra tint jitter was added).
- Story: 802, 803 (fasteners land after plates, gears and bearings; light before heavy among the rest), 804 (one seeded last bolt lands at `propT1Max`, waits at the rim, pull at most 0.5 s). The final slab time and `finalGapS` are untouched.

Not done:
- 399 (replace versus add): hiding a plate shard without touching its landing flash, glow notches and sound hooks is not safe, so props stay additive; `propShare` still sets the amount.
- 400 (plain fallback on painter failure): not cheap, since the plain shard set is separate; a failed painter still skips only that prop.
- 417 (the shard side of mass-aware bumps) on purpose: shards are never moved. 805 (1 degree wheel twist): there is no cheap wheel-rotation variable in the intro, so only `lastBolt` is exposed as the hook. 806 (latch sound and ring flash), 801 (`belongsTo` flag).
- Contacts only cover free flyers, not props that popped off a host.

Knobs: `DEBRIS.propFlip, propMissiles, propAlign, propOvershoot, propBeat, propBump, propSquash, propStretch, propPitch, propHeat, propShadow, propGlint` (all with unit, min and max).

---

## Slice 3 done

New files: `lib/intro/propFx.ts` (the event table, spark palettes, arc helpers), `lib/intro/audio/propSound.ts` (prop hits and cues), tests `tests/intro/propFx.test.ts` and `tests/intro/propSound.test.ts`. Touched: `swarm.ts` (kind 3 of the tear table, `withPropTears`), `swarmFx.ts` (drawing), `debris.ts` (event table, prop arcs, debug hook `__introMotion.propEvents`), `propMotion.ts` (contacts now keep their position), `fx.ts` (hands the table to the swarm), `audio/*` (new voices, `Cue.m` and `Cue.lp`), `tuning.ts` (new knobs in SWARM and DSND, all with unit, min, max).

Effects done: 601, 602, 603, 606, 607, 608, 610, 611, 614, 615 (gated on a local heat from the prop's distance to the core, because the wheel's heat never passes `arcThreshold` while props are alive), 621, 622 (two popped bolts spray oil; no hydraulic prop exists), 625, 642, 643, 650-652, 655, 661, 662, 665, 444 (a three-spark puff as a bolt pops off). Shard bumps also spark (cheap: same table).
Effects not done: 668 (a three-frame strobe: it would stack with the landing flashes and the final slab's flash, and it cannot be proven to stay under three flashes a second, so it is skipped). Per-spark gravity is not done (sparks only brake).

Audio done: 701, 702, 704, 705, 706, 707, 708, 714, 720, 721, 731, 733 (by depth layer), 741, 745 and 748 (prop voices never take the last `propHeadroom` voices of the cap), 750, 754, 756, 757, 759, 760, 776, 785-787.
Audio not done: 712 (no hollow prop in the table, so no bong), 744 (SND has no key; the pentatonic root is a local constant used only for the LEDs).

Changes to old tests: `debrissnd.test.ts` "every debris voice stays under the table cap" now leaves the prop voices out of the flyby/scrape/tink count (they have their own cap, tested in `propSound.test.ts`). `thinProps` in `schedule.ts` keeps the table under 12 cues per tenth of a second by dropping the quietest prop cues first. The shard cue list is unchanged.

---

## Slice 4 done

New files: `lib/intro/nameplate.ts` (the worn "GSX" plate), `lib/intro/debugCatalogue.ts` (dev-only lazy chunk), `docs/intro-props-howto.md`, `tests/intro/setpieces.test.ts`, `e2e/intro-props-slice4.spec.ts`. Touched: `props.ts`, `debris.ts`, `camera.ts`, `debrisMotion.ts`, `beats/wheel.ts`, `lifecycle.ts`, `runtime.ts`, `tuning.ts`, `shardSprite.ts` (optional text fields on `PaintCtx`), `audio/propSound.ts`, `hooks/usePerformanceMode.ts`, `e2e/intro-ttl.spec.ts`.

Done:
- 880 / 389: the final slab carries a worn aluminium nameplate stamped "GSX", drawn as an overlay in the slab's own frame (shard geometry tables, final slab time and `finalGapS` untouched).
- 864 Bearing Avalanche: a broken race and six loose balls (knob `propAvalanche`, full tier only) share one fan below the wheel and land inside about 0.2 s, all before the gap; sound is a quiet rattle that ranks below the fasteners.
- 801: `belongsTo` flag on every row, pools filter on it. 957: `?props=-gears,-springs` (debug only). 941: `PROP_SPECS` group. 942: `/?intro=debug&catalogue`. 951: how-to doc.
- Camera: 680 hang micro-shake (about 0.4 px at 720), 681 landing shake by sqrt(mass) from the final slab, megas and heavy props, 692 wider blur shutter for 0.12 s after the freeze. All off with strength 0 (reduced motion, minimal tier), no flashes added.
- 972 error guard (an own-origin uncaught error during playback ends in the fallback), 973 watchdog 24 s to 20 s, 974 release also drops props, hit tables and the plate sprite (audio nodes were already disconnected by `engine.dispose`).
- 889: checked, not added. The silence that exists is the 0.13 s mix cut before the pulse (`SND.silenceS`), plus the debris-free gap before the slab; no dead time was added.
- 820 / 836: e2e test that no prop centre sits in the title's box during the hang.
- Test-environment fixes (see the report): debug seek race, tier governors in debug, title baseline in the ttl spec.

Not done: 866 cable snap (no cable prop), 861 gearbox (the avalanche was cheaper), 881 as its own beat (the seeded last bolt of 804 already lingers; no rivet-specific one), 811 parts counter (the read-outs only run 2.3-3.2, after the debris is gone), 684 slow-motion tail (would move landing times), 805/806/808.

### Slice 4 closing notes
- Found by the new catalogue: five prop painters (flatWasher, ballBearing, rollerBearing, oRing, eyeBolt) called `ctx.fill(undefined, "evenodd")`, which a real canvas rejects, so those parts never painted. Fixed to `ctx.fill("evenodd")`.
- 820/836: free props whose hang spot falls on the heading's box are moved to the wheel-facing edge of it (`nudgeHold`, pure geometry, set once per layout through `fx.setAvoid`). Props still bolted to the wheel are not moved (the wheel reaches under the heading by design).
- E2E: the debug seek race, the two frame-time quality governors and the ttl title baseline were fixed; debris scrub-equality needs warm-up passes. `intro-impact` "same time gives the same frame" still fails with props on and off (first-visit state in the landing layer settles only after a few passes spaced in time); left unchanged.
