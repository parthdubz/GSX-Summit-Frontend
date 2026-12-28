// The audio code loads the first time a sound plays, so it never weighs on the first page load.
type PlayTick = typeof import("./sound").playTick;

export const playTick: PlayTick = (...args) => {
  void import("./sound").then((module) => module.playTick(...args));
};
