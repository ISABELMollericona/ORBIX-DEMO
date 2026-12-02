"use client";

export function LoginShowcase() {
  return (
    <section className="login-showcase" aria-label="Del proveedor al estante">
      <div className="showcase-content">
        <figure className="showcase-scene">
          <svg
            className="showcase-supermarket"
            viewBox="0 0 620 620"
            role="img"
            aria-labelledby="supermarket-title supermarket-description"
          >
            <title id="supermarket-title">Recorrido de mercadería al supermercado</title>
            <desc id="supermarket-description">
              Un camión llega al supermercado y una caja avanza hasta acomodarse en un estante.
            </desc>

            <g className="scene-product-flow" aria-hidden="true">
              <path className="scene-flow-line" d="M122 255c92-91 284-91 376 0" />
              <circle className="scene-flow-node" cx="122" cy="255" r="4" />
              <circle className="scene-flow-node" cx="498" cy="255" r="4" />
              <circle className="scene-product-halo" cx="192" cy="175" r="48" />
              <circle className="scene-product-halo" cx="310" cy="145" r="48" />
              <circle className="scene-product-halo" cx="428" cy="175" r="48" />
              <g className="scene-product-carton">
                <path d="M176 145h32v54h-32z" />
                <path className="scene-product-fold" d="m176 145 8-8h24l-8 8m-8 0v54" />
                <path className="scene-product-stamp" d="M184 171h16v13h-16z" />
              </g>
              <g className="scene-product-can">
                <path d="M298 128h24v7l5 6v49h-34v-49l5-6z" />
                <path className="scene-product-fold" d="M298 135h24m-29 6h34" />
                <path className="scene-product-stamp" d="M299 153h22v20h-22z" />
              </g>
              <g className="scene-product-bottle">
                <path d="M422 140h12v10l8 8v35h-28v-35l8-8z" />
                <path className="scene-product-fold" d="M422 150h12m-20 8h28" />
                <path className="scene-product-stamp" d="M418 166h20v14h-20z" />
              </g>
            </g>

            <g className="scene-world" transform="translate(0 285)">
            <path className="scene-ground" d="M25 285H595" />
            <path className="scene-road-line" d="M45 299H125M175 299H255M305 299H385M435 299H515" />

            <g className="scene-shop">
              <path className="scene-shop-body" d="M342 117h232v165H342z" />
              <path className="scene-roof" d="m326 117 18-51h229l19 51z" />
              <path className="scene-awning-base" d="M342 117h232v17c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22z" />
              <path className="scene-awning-stripes" d="M365 66h35l-13 51h-44zm71 0h35l-7 51h-35zm71 0h35l6 51h-35z" />
              <path className="scene-store-window" d="M362 165h92v102h-92z" />
              <path className="scene-store-door" d="M463 165h94v102h-94z" />
              <path className="scene-shelf" d="M473 214h78m-78 24h78m-78 24h78" />
              <g className="scene-shelf-stock">
                <path d="M478 202h12v10h-12zm19-7h14v17h-14zm21 4h13v13h-13zm19-9h13v18h-13z" />
                <path d="M478 221h14v16h-14zm22 5h12v11h-12zm20-8h14v19h-14zm20 2h12v17h-12z" />
                <path d="M478 242h12v19h-12zm19 5h14v14h-14zm22-7h12v19h-12zm19 3h14v16h-14z" />
              </g>
            </g>

            <g className="scene-truck">
              <path className="scene-truck-trailer" d="M45 200h137v70H45z" />
              <path className="scene-truck-cab" d="M182 216h40l27 28v26h-67z" />
              <path className="scene-truck-window" d="M194 222h23l18 19h-41z" />
              <path className="scene-truck-box" d="M222 245h22v18h-22z" />
              <circle className="scene-wheel" cx="91" cy="273" r="15" />
              <circle className="scene-wheel-core" cx="91" cy="273" r="6" />
              <circle className="scene-wheel" cx="206" cy="273" r="15" />
              <circle className="scene-wheel-core" cx="206" cy="273" r="6" />
              <path className="scene-truck-logo" d="M58 212h111v39H58z" />
              <g className="scene-truck-mark">
                <circle cx="112" cy="231" r="6" />
                <ellipse cx="112" cy="231" rx="9" ry="3.5" transform="rotate(-28 112 231)" />
                <circle cx="119" cy="227" r="1.8" />
              </g>
            </g>

            <g className="scene-delivery-box">
              <ellipse className="scene-delivery-shadow" cx="297" cy="231" rx="13" ry="2.5" />
              <path d="m282 204 15-8 15 8v17l-15 8-15-8z" />
              <path d="m282 204 15 8 15-8m-15 8v17" />
              <path className="scene-delivery-label" d="M291 216h6m-3-3v6" />
            </g>

            <g className="scene-received-check">
              <circle cx="552" cy="169" r="16" />
              <path d="m545 169 5 5 10-11" />
            </g>
            </g>
          </svg>

        </figure>
      </div>
    </section>
  );
}
