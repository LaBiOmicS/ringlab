<p align="center">
  <img src="public/ringlab.svg" width="72" height="72" alt="RingLab logo" />
</p>

<h1 align="center">RingLab</h1>

<p align="center">
  <b>Turn a $20 smart ring into a biosignal lab.</b><br />
  Live heart rate, SpO₂, raw PPG and motion from Colmi smart rings, straight from your browser.<br />
  No app, no account, no cloud.
</p>

<p align="center">
  <a href="https://labiomics.github.io/ringlab/"><b>Website</b></a> ·
  <a href="https://labiomics.github.io/ringlab/app/"><b>Open the app</b></a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  English · <a href="#español">Español</a> · <a href="#português">Português</a>
</p>

> **Early alpha.** The code is tested against a simulated ring; validation on real hardware is in progress.
> RingLab is a research and education tool, **not a medical device**, and is **not affiliated with Colmi**.

## What it does

- **Live vitals**: real-time heart rate and SpO₂, steps, battery and activity.
- **Raw signals**: stream raw PPG, the SpO₂ optical channel and the accelerometer; watch the waveform live.
- **Sensor feasibility test**: measures each ring's real sampling rate, jitter and lost samples, and keeps a
  comparison table across models and firmwares. Export samples (CSV) and reports (JSON).
- **Model-aware**: recognizes ten Colmi QRing models, reads firmware/hardware, checks the protocol after connecting.
- **Resilient**: automatic reconnection to the same ring when the Bluetooth link drops.
- **Private**: a static site. Data is decoded in your browser tab and never uploaded.

## Requirements

- Chrome, Edge or Opera on desktop (Windows, macOS, Linux, ChromeOS) or Android. Web Bluetooth is not available
  on iOS, Firefox or Safari.
- A Colmi ring that uses the **QRing** app: R02, R03, R06, R07, R08, R09, R10, R11, R12 or Ring 2 Pro.
  Rings sold with SmartHealth or Da Rings use other protocols and are not supported.
- The ring connects to one device at a time: turn off Bluetooth on the phone that uses QRing before pairing.

## Development

```bash
npm install
npm run dev      # http://localhost:5173 (landing) and /app/ (web app)
npm test         # unit tests (vitest), including a simulated Bluetooth ring
npm run build    # static build in dist/
npm run preview  # serve dist/
```

| Path | What |
|---|---|
| `index.html`, `src/site/` | Landing page (English, Spanish, Brazilian Portuguese) |
| `app/index.html`, `src/App.tsx`, `src/components/` | Web app (React) |
| `src/lib/colmi-ring-service.ts` | Bluetooth connection, reconnection, QRing commands |
| `src/lib/ring-models.ts` | Model catalog and detection |
| `src/lib/raw-signals.ts` | Raw packet decoding and sampling statistics |

Every push to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Credits

RingLab started as a rewrite of [KpG782/colmi-ring-webapp](https://github.com/KpG782/colmi-ring-webapp) (MIT)
and builds on the open work of
[tahnok/colmi_r02_client](https://github.com/tahnok/colmi_r02_client),
[DavidWAbrahams/ha-colmi-ble](https://github.com/DavidWAbrahams/ha-colmi-ble),
[saksham2001/PulseLoopiOS](https://github.com/saksham2001/PulseLoopiOS) (CC-BY-4.0),
[robinojw/openring](https://github.com/robinojw/openring),
[smittytone/RingCLI](https://github.com/smittytone/RingCLI) and
[edgeimpulse/example-data-collection-colmi-r02](https://github.com/edgeimpulse/example-data-collection-colmi-r02).
Colmi is a trademark of its owner.

## License

[MIT](LICENSE).

---

## Español

**RingLab** convierte un anillo inteligente Colmi de 20 dólares en un laboratorio de bioseñales: frecuencia cardíaca,
SpO₂, PPG crudo y movimiento en tiempo real, directamente en el navegador, sin app, sin cuenta y sin nube.
Incluye una prueba de viabilidad que mide la frecuencia de muestreo real, el jitter y las pérdidas de cada modelo.
Funciona en Chrome, Edge y Opera (computadora y Android). Es una herramienta de investigación y educación, no un
dispositivo médico. [Sitio web](https://labiomics.github.io/ringlab/?lang=es) ·
[Abrir la app](https://labiomics.github.io/ringlab/app/).

## Português

**RingLab** transforma um anel inteligente Colmi de US$ 20 num laboratório de biossinais: frequência cardíaca,
SpO₂, PPG bruto e movimento em tempo real, direto no navegador, sem app, sem conta e sem nuvem. Inclui um teste de
viabilidade que mede a taxa de amostragem real, o jitter e as perdas de cada modelo. Funciona no Chrome, Edge e
Opera (computador e Android). É uma ferramenta de pesquisa e ensino, não um dispositivo médico. O planejamento
detalhado está em [ROADMAP.md](ROADMAP.md). [Site](https://labiomics.github.io/ringlab/?lang=pt-BR) ·
[Abrir o app](https://labiomics.github.io/ringlab/app/).
