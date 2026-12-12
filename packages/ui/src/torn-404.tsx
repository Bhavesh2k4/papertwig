// The torn-paper 404 (owner's design, docs/design/brand/404-torn.svg), as markup so its
// masks and filters render inline in both apps. Artwork: its colours are part of the
// drawing, not theme roles, so they stay as written. Ids are prefixed to stay unique.
export function Torn404({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 820 400"
      role="img"
      aria-label="A sheet of paper printed with 404, the zero torn out of it"
      className={className}
    >
      <defs>
        <filter id="t404-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="4"
            seed="3"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter id="t404-fiber" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="4"
            seed="3"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
            result="d"
          />
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
            seed="9"
            result="f"
          />
          <feDisplacementMap in="d" in2="f" scale="7" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="t404-ink" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="1.1"
            numOctaves="2"
            seed="4"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="1.6"
            xChannelSelector="R"
            yChannelSelector="G"
            result="d"
          />
          <feGaussianBlur in="d" stdDeviation="0.35" />
        </filter>
        <filter id="t404-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" seed="2" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.36  0 0 0 0.06 0"
          />
        </filter>
        <filter id="t404-soft" x="-20%" y="-20%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
        <filter id="t404-tight" x="-5%" y="-5%" width="110%" height="120%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <filter id="t404-inner" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <mask id="t404-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="820" height="400">
          <rect width="820" height="400" fill="white" />
          <path
            d="M553.6,204.0 L551.8,212.1 L551.0,221.4 L549.2,230.0 L548.9,235.5 L542.3,246.5 L540.8,253.0 L532.9,264.1 L529.3,271.5 L525.9,275.3 L519.3,279.4 L516.5,284.2 L508.7,293.2 L503.1,301.7 L496.7,306.7 L491.3,308.1 L486.9,313.2 L478.0,315.0 L468.1,317.2 L460.9,318.6 L448.8,315.5 L439.3,314.3 L427.7,311.6 L421.4,310.4 L416.6,307.3 L407.4,303.8 L400.6,301.6 L392.2,301.1 L384.9,298.5 L380.0,295.4 L373.6,290.9 L368.1,287.4 L361.4,280.1 L356.3,274.2 L349.0,270.8 L339.6,266.1 L335.3,262.7 L328.0,258.0 L320.7,254.3 L316.8,251.2 L308.7,244.3 L304.0,239.8 L300.0,229.6 L296.4,222.6 L294.3,211.6 L296.5,200.6 L296.8,193.4 L295.9,182.0 L299.3,177.4 L300.1,171.5 L300.6,163.3 L304.5,158.1 L306.4,150.7 L309.2,142.3 L317.2,135.7 L324.0,129.4 L327.2,126.3 L336.3,120.7 L346.1,116.5 L352.4,113.3 L359.6,108.0 L362.9,104.7 L366.9,100.8 L370.9,98.9 L375.2,95.2 L381.5,91.2 L391.9,83.6 L397.6,83.0 L404.9,81.0 L410.4,78.6 L423.8,80.5 L432.2,83.2 L437.6,83.4 L444.6,83.2 L449.5,87.5 L462.6,89.1 L468.2,90.6 L472.8,92.1 L486.3,95.7 L494.7,102.7 L500.9,107.6 L510.4,114.6 L516.7,124.4 L521.6,128.9 L527.9,140.7 L533.1,151.2 L536.3,161.7 L541.5,169.5 L542.7,174.1 L547.4,180.4 L555.5,190.6 L558.7,199.5 Z"
            fill="black"
            filter="url(#t404-rough)"
          />
        </mask>
        <mask id="t404-ring" maskUnits="userSpaceOnUse" x="0" y="0" width="820" height="400">
          <path
            d="M566.2,204.0 L564.3,212.8 L563.3,223.0 L561.4,232.4 L561.0,238.5 L553.9,250.5 L552.2,257.6 L543.6,269.7 L539.7,277.8 L536.0,281.9 L528.8,286.4 L525.7,291.7 L517.2,301.5 L511.2,310.8 L504.2,316.2 L498.2,317.8 L493.5,323.4 L483.8,325.3 L473.0,327.8 L465.2,329.3 L452.0,325.9 L441.6,324.5 L428.9,321.6 L422.1,320.3 L416.8,316.9 L406.8,313.1 L399.3,310.6 L390.2,310.2 L382.3,307.4 L376.9,303.9 L370.0,299.0 L364.0,295.2 L356.6,287.2 L351.2,280.8 L343.1,277.1 L332.9,271.8 L328.2,268.1 L320.2,263.0 L312.3,258.9 L308.0,255.6 L299.2,248.0 L294.1,243.1 L289.8,232.0 L285.8,224.4 L283.5,212.3 L285.9,200.3 L286.2,192.4 L285.2,180.0 L288.9,174.9 L289.8,168.5 L290.4,159.5 L294.6,153.9 L296.6,145.8 L299.8,136.5 L308.5,129.3 L315.9,122.5 L319.4,119.0 L329.2,112.9 L340.0,108.3 L346.9,104.9 L354.7,99.1 L358.2,95.5 L362.6,91.2 L367.1,89.1 L371.7,85.1 L378.6,80.7 L389.9,72.4 L396.1,71.7 L404.1,69.5 L410.1,66.9 L424.7,69.0 L433.9,72.0 L439.7,72.2 L447.4,72.0 L452.7,76.7 L467.0,78.4 L473.1,80.0 L478.1,81.6 L492.8,85.6 L502.0,93.3 L508.8,98.6 L519.1,106.2 L526.0,117.0 L531.3,121.9 L538.2,134.8 L543.8,146.2 L547.3,157.7 L553.0,166.3 L554.4,171.3 L559.4,178.2 L568.2,189.3 L571.8,199.1 Z"
            fill="white"
            filter="url(#t404-fiber)"
          />
        </mask>
        <mask id="t404-hole" maskUnits="userSpaceOnUse" x="0" y="0" width="820" height="400">
          <path
            d="M553.6,204.0 L551.8,212.1 L551.0,221.4 L549.2,230.0 L548.9,235.5 L542.3,246.5 L540.8,253.0 L532.9,264.1 L529.3,271.5 L525.9,275.3 L519.3,279.4 L516.5,284.2 L508.7,293.2 L503.1,301.7 L496.7,306.7 L491.3,308.1 L486.9,313.2 L478.0,315.0 L468.1,317.2 L460.9,318.6 L448.8,315.5 L439.3,314.3 L427.7,311.6 L421.4,310.4 L416.6,307.3 L407.4,303.8 L400.6,301.6 L392.2,301.1 L384.9,298.5 L380.0,295.4 L373.6,290.9 L368.1,287.4 L361.4,280.1 L356.3,274.2 L349.0,270.8 L339.6,266.1 L335.3,262.7 L328.0,258.0 L320.7,254.3 L316.8,251.2 L308.7,244.3 L304.0,239.8 L300.0,229.6 L296.4,222.6 L294.3,211.6 L296.5,200.6 L296.8,193.4 L295.9,182.0 L299.3,177.4 L300.1,171.5 L300.6,163.3 L304.5,158.1 L306.4,150.7 L309.2,142.3 L317.2,135.7 L324.0,129.4 L327.2,126.3 L336.3,120.7 L346.1,116.5 L352.4,113.3 L359.6,108.0 L362.9,104.7 L366.9,100.8 L370.9,98.9 L375.2,95.2 L381.5,91.2 L391.9,83.6 L397.6,83.0 L404.9,81.0 L410.4,78.6 L423.8,80.5 L432.2,83.2 L437.6,83.4 L444.6,83.2 L449.5,87.5 L462.6,89.1 L468.2,90.6 L472.8,92.1 L486.3,95.7 L494.7,102.7 L500.9,107.6 L510.4,114.6 L516.7,124.4 L521.6,128.9 L527.9,140.7 L533.1,151.2 L536.3,161.7 L541.5,169.5 L542.7,174.1 L547.4,180.4 L555.5,190.6 L558.7,199.5 Z"
            fill="white"
            filter="url(#t404-rough)"
          />
        </mask>
        <clipPath id="t404-pg">
          <rect x="0" y="0" width="820" height="400" rx="3" />
        </clipPath>
      </defs>
      <g mask="url(#t404-hole)">
        <rect width="820" height="400" fill="var(--torn-edge)" />
        <path
          fillRule="evenodd"
          d="M0,0 H820 V400 H0 Z M553.6,204.0 L551.8,212.1 L551.0,221.4 L549.2,230.0 L548.9,235.5 L542.3,246.5 L540.8,253.0 L532.9,264.1 L529.3,271.5 L525.9,275.3 L519.3,279.4 L516.5,284.2 L508.7,293.2 L503.1,301.7 L496.7,306.7 L491.3,308.1 L486.9,313.2 L478.0,315.0 L468.1,317.2 L460.9,318.6 L448.8,315.5 L439.3,314.3 L427.7,311.6 L421.4,310.4 L416.6,307.3 L407.4,303.8 L400.6,301.6 L392.2,301.1 L384.9,298.5 L380.0,295.4 L373.6,290.9 L368.1,287.4 L361.4,280.1 L356.3,274.2 L349.0,270.8 L339.6,266.1 L335.3,262.7 L328.0,258.0 L320.7,254.3 L316.8,251.2 L308.7,244.3 L304.0,239.8 L300.0,229.6 L296.4,222.6 L294.3,211.6 L296.5,200.6 L296.8,193.4 L295.9,182.0 L299.3,177.4 L300.1,171.5 L300.6,163.3 L304.5,158.1 L306.4,150.7 L309.2,142.3 L317.2,135.7 L324.0,129.4 L327.2,126.3 L336.3,120.7 L346.1,116.5 L352.4,113.3 L359.6,108.0 L362.9,104.7 L366.9,100.8 L370.9,98.9 L375.2,95.2 L381.5,91.2 L391.9,83.6 L397.6,83.0 L404.9,81.0 L410.4,78.6 L423.8,80.5 L432.2,83.2 L437.6,83.4 L444.6,83.2 L449.5,87.5 L462.6,89.1 L468.2,90.6 L472.8,92.1 L486.3,95.7 L494.7,102.7 L500.9,107.6 L510.4,114.6 L516.7,124.4 L521.6,128.9 L527.9,140.7 L533.1,151.2 L536.3,161.7 L541.5,169.5 L542.7,174.1 L547.4,180.4 L555.5,190.6 L558.7,199.5 Z"
          transform="translate(4 10)"
          fill="var(--torn-shadow)"
          opacity="0.45"
          filter="url(#t404-inner)"
        />
      </g>
      <g mask="url(#t404-cut)">
        <g fill="var(--foreground)" filter="url(#t404-ink)">
          <g transform="translate(131.6,310.0)">
            <g transform="translate(0.00,0.00) scale(0.30000,-0.30000)">
              <path d="M23 125V276Q73 337 109.5 389.0Q146 441 172.0 487.0Q198 533 215.5 576.0Q233 619 246 661H525V251H619V125H525V0H365V125ZM365 251V557H355Q333 499 306.0 447.5Q279 396 247.5 350.5Q216 305 181 262V251Z" />
            </g>
          </g>
          <g transform="translate(497.0,310.0)">
            <g transform="translate(0.00,0.00) scale(0.30000,-0.30000)">
              <path d="M23 125V276Q73 337 109.5 389.0Q146 441 172.0 487.0Q198 533 215.5 576.0Q233 619 246 661H525V251H619V125H525V0H365V125ZM365 251V557H355Q333 499 306.0 447.5Q279 396 247.5 350.5Q216 305 181 262V251Z" />
            </g>
          </g>
        </g>
        <g mask="url(#t404-ring)">
          <rect width="820" height="400" fill="var(--card)" />
        </g>
      </g>
    </svg>
  );
}
