type SectionHeaderProps = {
  eyebrow: string;
  title: string;
};

export function SectionHeader({ eyebrow, title }: SectionHeaderProps) {
  return (
    <>
      <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-violet-300 uppercase">{eyebrow}</p>
      <h2 className="mb-4 text-2xl font-semibold text-violet-50 sm:text-4xl">{title}</h2>
    </>
  );
}
