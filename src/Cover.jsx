import lens from './lens.svg';

// 19 columns. The glass occupies the cap height of the first line.
export default function Cover() {
  return (
    <header className="cover">
      <h1 aria-label="IAG 灯光编排">
        <svg viewBox="0 0 380 500" aria-hidden="true" className="cover-type">
          <defs>
            <pattern id="cover-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M0 20V0H20" fill="none" stroke="currentColor" strokeOpacity=".32" />
            </pattern>
          </defs>
          <path fill="url(#cover-grid)" d="M0 0H380V500H0Z" />
          <path fill="none" stroke="currentColor" strokeOpacity=".48" strokeWidth=".5" d="M0 0V500H380V0" />
          <path fill="currentColor" d="M360 480H380V500H360Z" />
          <g fill="currentColor">
            <text x="23" y="217" fontSize="146" textLength="218" lengthAdjust="spacingAndGlyphs">IAG</text>
            <text x="25" y="286" fontSize="80" textLength="329" lengthAdjust="spacingAndGlyphs">LIGHTING</text>
            <text x="28" y="350" fontSize="73" textLength="326" lengthAdjust="spacingAndGlyphs">ARRANGER</text>
            <text x="28" y="395" fontSize="36" letterSpacing="-.02em">灯光编排</text>
          </g>
          <image href={lens} x="234" y="96" width="136" height="148" />
        </svg>
      </h1>
    </header>
  );
}
