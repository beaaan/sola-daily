import { getPuzzleNumber, getRecentDayKeys } from '../../shared/engine';

type ArchiveDrawerProps = {
  todayUtc: string;
  activeDayKey: string;
  isPractice: boolean;
  onSelectDay: (dayKey: string) => void;
  onSelectPractice: () => void;
  onClose: () => void;
};

export function ArchiveDrawer({
  todayUtc,
  activeDayKey,
  isPractice,
  onSelectDay,
  onSelectPractice,
  onClose,
}: ArchiveDrawerProps) {
  const days = getRecentDayKeys(todayUtc, 7);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 12, 9, 0.56)' }}
      onClick={onClose}
    >
      <div
        className="sola-enter w-full max-w-[360px] rounded-2xl border p-4 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--sola-surface)',
          borderColor: 'var(--sola-border-strong)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold">Daily Archive</h3>
            <p className="text-[11px]" style={{ color: 'var(--sola-muted)' }}>
              Same deterministic UTC optics for every Redditor
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close archive"
            className="w-8 h-8 rounded-full border flex items-center justify-center text-sm cursor-pointer"
            style={{ borderColor: 'var(--sola-border)' }}
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          {days.map((day, idx) => {
            const num = getPuzzleNumber(day);
            const active = !isPractice && day === activeDayKey;
            return (
              <button
                key={day}
                type="button"
                onClick={() => {
                  onSelectDay(day);
                  onClose();
                }}
                className="flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: active
                    ? 'var(--sola-accent-soft)'
                    : 'var(--sola-tray)',
                  borderColor: active
                    ? 'var(--sola-accent)'
                    : 'var(--sola-border)',
                }}
              >
                <span className="flex items-center gap-2">
                  <span className="font-bold tabular-nums">SOLA #{num}</span>
                  {idx === 0 && (
                    <span
                      className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-full font-semibold"
                      style={{
                        backgroundColor: 'var(--sola-accent)',
                        color: '#FFFFFF',
                      }}
                    >
                      Today
                    </span>
                  )}
                </span>
                <span className="tabular-nums" style={{ color: 'var(--sola-muted)' }}>
                  {day}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectPractice();
            onClose();
          }}
          className="w-full py-2.5 rounded-xl border text-xs font-semibold cursor-pointer"
          style={{
            borderColor: 'var(--sola-accent)',
            color: 'var(--sola-accent)',
            backgroundColor: 'var(--sola-accent-soft)',
          }}
        >
          ✦ Generate Unlimited Practice Triad
        </button>
      </div>
    </div>
  );
}
