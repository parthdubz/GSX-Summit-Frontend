// Kept apart from schedule.ts on purpose: the eager sound controller needs this one line, and importing it from schedule.ts dragged the whole debris and prop code into the main page chunk.
// Error between where the audio clock says a cue starts and where the timeline says it should, in ms. origin is the audio time of timeline 0.
export const offsetMs = (audioStart: number, origin: number, cueT: number, speed = 1) => (audioStart - (origin + cueT / speed)) * 1000;
