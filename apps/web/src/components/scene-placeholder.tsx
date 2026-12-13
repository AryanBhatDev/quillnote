/**
 * Static stand-in for the Rive scene (#26 replaces it with the .riv from #25).
 * It reserves the artboards' exact shapes: 1600×900 from 768px up, 900×1200
 * below. Each SVG fills the frame and is fit with `contain` like the Rive
 * canvas will be, and the artboard ground is the frame's --bg-1, so
 * letterboxing is invisible. It draws the loop's resting frame in the site's
 * tokens: the TUI with the new note on top, and the file it was saved to.
 * Accent is absent because nothing is live at rest (direction.md, Accent).
 */

const notes = [
  { title: "Standup notes", when: "just now" },
  { title: "Groceries", when: "2h" },
  { title: "Reading list", when: "1d" },
  { title: "Deploy checklist", when: "3d" },
];

function FileTile({ x, y, size, text }: { x: number; y: number; size: number; text: number }) {
  const glyph = size * 0.44;
  const gx = x + (size - glyph) / 2;
  const gy = y + (size - glyph) / 2;
  const cx = x + size / 2;
  return (
    <g>
      <rect x={x} y={y} width={size} height={size} rx={size / 4} className="fill-bg-2 stroke-line-2" strokeWidth={2} />
      {/* document glyph: a page with a folded corner and two lines */}
      <path
        d={`M${gx} ${gy}h${glyph * 0.62}l${glyph * 0.38} ${glyph * 0.38}v${glyph * 0.62}h${-glyph}z`}
        className="fill-none stroke-text-3"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path
        d={`M${gx + glyph * 0.22} ${gy + glyph * 0.6}h${glyph * 0.56}M${gx + glyph * 0.22} ${gy + glyph * 0.8}h${glyph * 0.4}`}
        className="stroke-text-3"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <text x={cx} y={y + size + text * 1.6} textAnchor="middle" fontSize={text} className="fill-text-2 font-mono">
        notes.json
      </text>
      <text x={cx} y={y + size + text * 3.1} textAnchor="middle" fontSize={text} className="fill-text-3 font-mono">
        13 notes
      </text>
    </g>
  );
}

function DesktopArtboard() {
  const win = { x: 96, y: 96, w: 1056, h: 708 };
  const rowH = 64;
  const listW = 464;
  return (
    <svg viewBox="0 0 1600 900" data-artboard="desktop" aria-hidden className="hidden size-full md:block">
      <rect x={win.x} y={win.y} width={win.w} height={win.h} rx={20} className="fill-bg-1 stroke-line-2" strokeWidth={2} />
      <text x={win.x + 32} y={win.y + 42} fontSize={26} className="fill-text-3 font-mono">
        ~/notes · quill
      </text>
      <path d={`M${win.x} ${win.y + 64}h${win.w}`} className="stroke-line-1" strokeWidth={2} />

      {notes.map((note, i) => {
        const y = win.y + 88 + i * rowH;
        return (
          <g key={note.title}>
            {i === 0 && <rect x={win.x + 16} y={y} width={listW - 32} height={rowH - 8} rx={12} className="fill-bg-active" />}
            <text x={win.x + 40} y={y + 38} fontSize={26} className={`font-mono ${i === 0 ? "fill-text-1" : "fill-text-2"}`}>
              {note.title}
            </text>
            <text x={win.x + listW - 40} y={y + 38} fontSize={26} textAnchor="end" className="fill-text-3 font-mono">
              {note.when}
            </text>
          </g>
        );
      })}

      <path d={`M${win.x + listW} ${win.y + 64}v${win.h - 128}`} className="stroke-line-1" strokeWidth={2} />
      <text x={win.x + listW + 40} y={win.y + 132} fontSize={32} className="fill-text-1 font-mono">
        Standup notes
      </text>
      <text x={win.x + listW + 40} y={win.y + 172} fontSize={26} className="fill-text-3 font-mono">
        #work
      </text>
      {["- Ship the install site", "- Try quill migrate", "- Review the TUI footer"].map((line, i) => (
        <text key={line} x={win.x + listW + 40} y={win.y + 236 + i * 44} fontSize={26} className="fill-text-2 font-mono">
          {line}
        </text>
      ))}

      <path d={`M${win.x} ${win.y + win.h - 64}h${win.w}`} className="stroke-line-1" strokeWidth={2} />
      <text x={win.x + 32} y={win.y + win.h - 22} fontSize={26} className="fill-text-3 font-mono">
        n new · e edit · d delete · / search · q quit
      </text>

      {/* the wire from the window to the file, at rest */}
      <path d="M1152 418h112" className="stroke-line-2" strokeWidth={3} />
      <FileTile x={1264} y={354} size={128} text={26} />
    </svg>
  );
}

function PhoneArtboard() {
  const win = { x: 60, y: 60, w: 780, h: 800 };
  const rowH = 88;
  return (
    <svg viewBox="0 0 900 1200" data-artboard="phone" aria-hidden className="size-full md:hidden">
      <rect x={win.x} y={win.y} width={win.w} height={win.h} rx={20} className="fill-bg-1 stroke-line-2" strokeWidth={2} />
      <text x={win.x + 36} y={win.y + 54} fontSize={34} className="fill-text-3 font-mono">
        ~/notes · quill
      </text>
      <path d={`M${win.x} ${win.y + 84}h${win.w}`} className="stroke-line-1" strokeWidth={2} />

      {notes.map((note, i) => {
        const y = win.y + 108 + i * rowH;
        return (
          <g key={note.title}>
            {i === 0 && <rect x={win.x + 16} y={y} width={win.w - 32} height={rowH - 12} rx={14} className="fill-bg-active" />}
            <text x={win.x + 44} y={y + 50} fontSize={34} className={`font-mono ${i === 0 ? "fill-text-1" : "fill-text-2"}`}>
              {note.title}
            </text>
            <text x={win.x + win.w - 44} y={y + 50} fontSize={34} textAnchor="end" className="fill-text-3 font-mono">
              {note.when}
            </text>
          </g>
        );
      })}

      <path d={`M${win.x} ${win.y + win.h - 84}h${win.w}`} className="stroke-line-1" strokeWidth={2} />
      <text x={win.x + 36} y={win.y + win.h - 30} fontSize={34} className="fill-text-3 font-mono">
        n new · / search · q quit
      </text>

      <path d={`M450 ${win.y + win.h}v40`} className="stroke-line-2" strokeWidth={3} />
      <FileTile x={386} y={win.y + win.h + 40} size={128} text={34} />
    </svg>
  );
}

export function ScenePlaceholder() {
  return (
    <div
      role="img"
      aria-label="quill running in a terminal: a list of notes with the newest, Standup notes, saved to notes.json."
      data-scene="placeholder"
      className="scene-frame size-full overflow-hidden rounded-2xl bg-bg-1 shadow-elev-frame"
    >
      <DesktopArtboard />
      <PhoneArtboard />
    </div>
  );
}
