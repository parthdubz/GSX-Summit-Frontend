import type gsap from "gsap";
import { onIntroClear } from "../explode";
import { removeSwarmCanvases } from "../swarmFx";

// The swarm needs no tween of its own: the debris beat's single clock tween feeds it time through the compositor (fx.setTime), so every piece, spark, drop and speck is a pure function of the timeline's seconds. This beat only makes sure its two canvases are gone when the intro is cleared, by name, so a strict-mode double mount cannot leave a stale one behind.
export function addSwarmBeats(tl: gsap.core.Timeline) {
  void tl;
  onIntroClear(removeSwarmCanvases);
}
