"use client";

export function LoginShowcase() {
  return (
    <section className="login-showcase" aria-label="Del proveedor al estante">
      <div className="showcase-content">
        <header className="showcase-heading">
          <p>ASÍ SE MUEVE TU SUPERMERCADO</p>
          <h2>Del proveedor<br />al estante.</h2>
          <span>ORBIX conecta cada paso de tu operación.</span>
        </header>

        <figure className="showcase-scene">
          <figcaption className="showcase-scene-label">
            <span className="showcase-scene-dot" />
            COMPRAS · LOGÍSTICA · INVENTARIO
          </figcaption>

          <svg
            className="showcase-supermarket"
            viewBox="0 0 620 330"
            role="img"
            aria-labelledby="supermarket-title supermarket-description"
          >
            <title id="supermarket-title">Recorrido de mercadería al supermercado</title>
            <desc id="supermarket-description">
              Un camión de reparto llega al supermercado y la mercadería se acomoda en sus estantes.
            </desc>

            <path className="scene-ground" d="M25 285H595" />
            <path className="scene-road-line" d="M45 299H125M175 299H255M305 299H385M435 299H515" />

            <g className="scene-shop">
              <path className="scene-shop-body" d="M342 117h232v165H342z" />
              <path className="scene-roof" d="m326 117 18-51h229l19 51z" />
              <path className="scene-awning-base" d="M342 117h232v17c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22c0 12-10 22-22 22s-22-10-22-22z" />
              <path className="scene-awning-stripes" d="M365 66h35l-13 51h-44zm71 0h35l-7 51h-35zm71 0h35l6 51h-35z" />
              <path className="scene-store-window" d="M362 165h92v102h-92z" />
              <path className="scene-store-door" d="M463 165h94v102h-94z" />
              <text className="scene-store-name" x="408" y="188" textAnchor="middle">ORBIX MARKET</text>
              <path className="scene-shelf" d="M473 214h78m-78 24h78m-78 24h78" />
              <g className="scene-shelf-stock">
                <path d="M478 202h12v10h-12zm19-7h14v17h-14zm21 4h13v13h-13zm19-9h13v18h-13z" />
                <path d="M478 221h14v16h-14zm22 5h12v11h-12zm20-8h14v19h-14zm20 2h12v17h-12z" />
                <path d="M478 242h12v19h-12zm19 5h14v14h-14zm22-7h12v19h-12zm19 3h14v16h-14z" />
              </g>
            </g>

            <g className="scene-person">
              <ellipse className="scene-person-shadow" cx="330" cy="282" rx="17" ry="3" />
              <path className="scene-person-trousers" d="M320 239h10l-2 27-5 12h-9l5-15zm11 0h10l2 27 7 12h-9l-10-14z" />
              <path className="scene-person-shoes" d="M314 275h9v4l-3 3h-11q0-4 5-7m20 0h9l5 4v3h-13z" />
              <path className="scene-person-arm" d="M319 214q-5 2-7 9l-5 10 5 4 9-11m16-12q6 3 8 10l5 7 7-2" />
              <path className="scene-person-shirt" d="M320 208q9-5 18 1l6 28q-8 6-25 3l-5-3 3-23q1-4 3-6z" />
              <path className="scene-person-collar" d="m324 208 5 6 5-6m-5 6v5" />
              <path className="scene-person-pocket" d="M334 220h6v7h-6z" />
              <path className="scene-person-neck" d="M325 202h8v9h-8z" />
              <circle className="scene-person-skin" cx="329" cy="196" r="9" />
              <path className="scene-person-hair" d="M320 197q-2-9 5-12 8-4 13 3 2 3 1 8l-4-2-3-5q-5 6-12 8z" />
              <circle className="scene-person-eye" cx="333" cy="198" r="1" />
              <path className="scene-person-profile" d="m337 200 2 2-2 1m-5 3q2 1 4 0" />
              <path className="scene-person-hand" d="m307 231-3 2 3 4 3-1m40-6 3 3 5-2" />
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
              <text className="scene-truck-label" x="113" y="236" textAnchor="middle">ORBIX · LOGÍSTICA</text>
            </g>

            <g className="scene-delivery-box">
              <path d="m282 204 15-8 15 8v17l-15 8-15-8z" />
              <path d="m282 204 15 8 15-8m-15 8v17" />
            </g>

            <g className="scene-received-check">
              <circle cx="552" cy="169" r="16" />
              <path d="m545 169 5 5 10-11" />
            </g>
          </svg>

          <div className="showcase-stages" aria-hidden="true">
            <span><i /> Proveedor</span>
            <span><i /> Reposición</span>
            <span><i /> Estante</span>
          </div>
          <p className="showcase-scene-caption">
            <strong>De la recepción al estante.</strong> Cada movimiento, organizado por ORBIX.
          </p>
        </figure>
      </div>
    </section>
  );
}
