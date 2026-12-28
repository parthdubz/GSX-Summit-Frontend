// ?intro=debug (the pausing scrubber, __intro and __introRender, the prop catalogue) is for development and the e2e runs.
// A production build only honours it when it was built with NEXT_PUBLIC_INTRO_DEBUG=1 (the Playwright config does that),
// so a public link cannot park a visitor on a black screen.
export const DEBUG_ALLOWED = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_INTRO_DEBUG === "1";

export const isDebugSearch = (search: string) => DEBUG_ALLOWED && new URLSearchParams(search).get("intro") === "debug";
