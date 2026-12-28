export function CosmicBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#05030c]">
      <div className="absolute inset-0 bg-gradient-to-br from-violet-900/30 via-transparent to-blue-900/20" />
      <div className="absolute -top-1/3 -right-1/4 h-[70vw] w-[70vw] rounded-full bg-violet-700/10 blur-3xl fx-blob-v" />
      <div className="absolute bottom-0 left-1/4 h-[50vw] w-[50vw] rounded-full bg-blue-700/10 blur-3xl fx-blob-b" />
      <div data-stars className="absolute inset-0 opacity-50 [background-image:radial-gradient(1px_1px_at_20%_30%,#fff,transparent),radial-gradient(1px_1px_at_60%_70%,#fff,transparent),radial-gradient(1px_1px_at_80%_20%,#fff,transparent),radial-gradient(1px_1px_at_35%_85%,#fff,transparent),radial-gradient(1px_1px_at_90%_55%,#fff,transparent),radial-gradient(1px_1px_at_10%_65%,#fff,transparent)] [background-size:220px_220px] animate-[star-drift_90s_linear_infinite] fx-loop" />
    </div>
  );
}
