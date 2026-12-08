/**
 * Textos da página de apresentação em inglês, espanhol e português do Brasil.
 * O inglês é inserido no HTML no build (plugin em vite.config.ts); os outros idiomas
 * são aplicados no navegador. Valores podem conter HTML simples (escrito por nós).
 */

export const LANGS = ['en', 'es', 'pt-BR'] as const;
export type Lang = (typeof LANGS)[number];

type Dict = Record<string, string>;

const en: Dict = {
  'meta.title': 'RingLab — Turn a $20 smart ring into a biosignal lab',
  'meta.description':
    'Open-source web app for Colmi smart rings. Live heart rate, SpO₂, raw PPG and motion straight from your browser. No app, no account, no cloud.',

  'nav.features': 'Features',
  'nav.how': 'How it works',
  'nav.science': 'For researchers',
  'nav.rings': 'Rings',
  'nav.roadmap': 'Roadmap',
  'nav.faq': 'FAQ',
  'nav.cta': 'Open the app',

  'hero.badge': 'Early alpha · Open source · MIT',
  'hero.title': 'Turn a $20 smart ring into a <span class="grad">biosignal lab</span>.',
  'hero.subtitle':
    'RingLab connects to Colmi smart rings straight from your browser. Live heart rate, SpO₂, raw PPG and motion: no app, no account, no cloud. Your data never leaves your device.',
  'hero.cta1': 'Launch the web app',
  'hero.cta2': 'Star on GitHub',
  'hero.note': 'Works in Chrome, Edge and Opera on desktop and Android.',
  'hero.mock.status': 'Connected',
  'hero.mock.hr': 'Heart rate',
  'hero.mock.spo2': 'SpO₂',
  'hero.mock.ppg': 'Raw PPG · live',
  'hero.mock.caption': 'Illustration',

  'stats.cost': 'hardware cost',
  'stats.servers': 'servers or accounts',
  'stats.models': 'Colmi models recognized',
  'stats.langs': 'languages',

  'problem.eyebrow': 'The problem',
  'problem.title': 'Wearable data shouldn’t be locked inside a phone app.',
  'problem.text':
    'Cheap smart rings carry real sensors (optical PPG, SpO₂, an accelerometer), but their companion apps keep the data behind accounts and clouds and show only polished numbers. Researchers, engineers and curious people get no raw signal, no export and no way to check accuracy.',
  'solution.eyebrow': 'The solution',
  'solution.title': 'RingLab opens the sensor.',
  'solution.text':
    'A static web app that talks Bluetooth directly to the ring, decodes the open QRing protocol and gives you both a friendly dashboard and the raw signals underneath.',

  'features.title': 'Everything runs in your browser',
  'features.subtitle': 'One link. No installs. No uploads.',
  'f1.title': 'Live vitals',
  'f1.text': 'Real-time heart rate and SpO₂, plus steps, battery and activity from the ring.',
  'f2.title': 'Raw PPG & motion',
  'f2.text': 'Stream the raw optical and accelerometer signals, watch the waveform live and export every packet to CSV.',
  'f3.title': 'Sensor feasibility test',
  'f3.text': 'Measure each ring’s real sampling rate, jitter and packet loss, and compare models and firmwares side by side.',
  'f4.title': 'Private by design',
  'f4.text': 'No backend, no account, no tracking. Data stays in your browser until you export it.',
  'f5.title': 'Resilient connection',
  'f5.text': 'Automatic reconnection when the link drops, with clear diagnostics when something goes wrong.',
  'f6.title': 'Model-aware',
  'f6.text': 'Recognizes ten Colmi models, reads firmware and hardware, and shows what each ring can do.',

  'how.title': 'Up and running in under a minute',
  'how1.title': 'Open RingLab',
  'how1.text': 'Visit the web app in Chrome, Edge or Opera. Nothing to install.',
  'how2.title': 'Pair your ring',
  'how2.text': 'Turn off Bluetooth on the phone that uses QRing, then pick your ring in the browser’s Bluetooth window.',
  'how3.title': 'Explore and export',
  'how3.text': 'Watch live vitals, record a research session and export CSV, EDF or WFDB for your own analysis. No ring yet? Try the built-in simulator.',

  'science.eyebrow': 'For biomedical engineering',
  'science.title': 'A low-cost bench for real biosignal work',
  'science.text':
    'Professional acquisition systems cost thousands. A US$ 20 ring and a laptop can cover a surprising part of teaching and research, as long as you can reach the raw signal and know its limits. RingLab is built to measure exactly that.',
  's1.title': 'Characterize the sensor',
  's1.text': 'Sampling rate, jitter and losses per model and firmware: numbers rarely published for these devices.',
  's2.title': 'Raw PPG analysis',
  's2.text': 'Heart rate, inter-beat intervals and respiration derived from the PPG waveform.',
  's3.title': 'Motion artifacts',
  's3.text': 'Simultaneous PPG and accelerometer for artifact-removal and signal-quality research.',
  's4.title': 'Open data formats',
  's4.text': 'CSV and JSON, plus EDF and WFDB (PhysioNet) per ring, with guided protocols, event markers and pseudonymized sessions.',
  'science.available': 'Available',
  'science.soon': 'Roadmap',
  'science.disclaimer':
    'RingLab is a research and education tool, not a medical device. Do not use it for diagnosis or treatment.',

  'ai.eyebrow': 'Experimental',
  'ai.title': 'On-device AI that never phones home',
  'ai.text':
    'Ask questions about your own sleep, heart rate and sessions with Gemini Nano, the AI model built into desktop Chrome. The numbers are computed in code; the model only explains them, and nothing leaves your computer.',
  'ai.q1': '“How did I sleep this week?”',
  'ai.q2': '“Has my resting heart rate changed?”',
  'ai.q3': '“Summarize today’s research session.”',

  'rings.title': 'Supported rings',
  'rings.subtitle':
    'Colmi rings that ship with the QRing app share one open protocol. RingLab recognizes all of them; hardware validation is in progress.',
  'rings.model': 'Model',
  'rings.temp': 'Skin temperature',
  'rings.accel': 'Accelerometer',
  'rings.status': 'Status',
  'rings.pending': 'Recognized · validation pending',
  'rings.yes': 'Yes',
  'rings.no': 'No',
  'rings.unknown': 'Unconfirmed',
  'rings.note':
    'Rings sold with the SmartHealth or Da Rings apps use different protocols and are not supported. Sensor details come from open-source projects and are not yet verified by RingLab.',

  'roadmap.title': 'Roadmap',
  'roadmap.subtitle': 'Built in the open. Follow along or contribute on GitHub.',
  'status.done': 'Done',
  'status.next': 'Next',
  'status.planned': 'Planned',
  'status.beta': 'Beta',
  'r1': 'Static web app on GitHub Pages',
  'r2': 'Connection, model detection and auto-reconnect',
  'r3': 'Raw-signal feasibility test across models',
  'r4': 'Sleep stages, SpO₂ history, HRV and temperature',
  'r5': 'Local history (IndexedDB) and CSV/JSON backup',
  'r6': 'Installable app (PWA) and Chrome extension',
  'r7': 'Research mode: sessions, event markers, several rings at once',
  'r8': 'Biosignal bench: raw PPG analysis and PhysioNet formats',
  'r9': 'On-device AI with Gemini Nano',
  'r10': 'Validation on real rings, model by model (R02–R12, Ring 2 Pro)',

  'privacy.title': 'Your body, your data',
  'privacy.text':
    'RingLab is a static site. There is no server to send data to: Bluetooth packets are decoded inside your browser tab and stored only on your device. Export when you want, delete when you want.',
  'privacy.p1': 'No account',
  'privacy.p2': 'No backend',
  'privacy.p3': 'No tracking',
  'privacy.p4': 'Open source',

  'faq.title': 'Frequently asked questions',
  'faq.q1': 'Does it work on iPhone?',
  'faq.a1':
    'Not yet. Browsers on iOS don’t support Web Bluetooth. RingLab works in Chrome, Edge and Opera on desktop (Windows, macOS, Linux, ChromeOS) and on Android.',
  'faq.q2': 'Which ring should I buy?',
  'faq.a2':
    'Any Colmi ring whose manual points to the QRing app: R02, R03, R06, R08, R09, R10, R12 and others. Check the app before buying; some listings ship different firmware.',
  'faq.q3': 'Is it a medical device?',
  'faq.a3': 'No. It is a research and education tool. Readings from low-cost wearables are approximate.',
  'faq.q4': 'Is RingLab affiliated with Colmi?',
  'faq.a4': 'No. RingLab is an independent open-source project. Colmi is a trademark of its owner.',
  'faq.q5': 'Can I use my phone and RingLab at the same time?',
  'faq.a5':
    'The ring connects to one device at a time. Turn off Bluetooth on the phone (or close QRing) before pairing with RingLab.',
  'faq.q6': 'How much does it cost?',
  'faq.a6': 'Nothing. RingLab is free and open source under the MIT license.',

  'cta.title': 'Put a lab on your finger.',
  'cta.text': 'Open the app, pair your ring and see your own raw signals in under a minute.',
  'cta.btn': 'Launch RingLab',
  'cta.ext': 'Or install it as a Chrome extension (.zip, load unpacked)',

  'footer.tagline': 'Open biosignal lab for low-cost smart rings.',
  'footer.credits': 'Built on the open work of',
  'footer.disclaimer': 'Not a medical device. Not affiliated with Colmi.',
  'footer.license': 'MIT License',
};

const es: Dict = {
  'meta.title': 'RingLab — Convierte un anillo inteligente de 20 dólares en un laboratorio de bioseñales',
  'meta.description':
    'Aplicación web de código abierto para anillos inteligentes Colmi. Frecuencia cardíaca, SpO₂, PPG crudo y movimiento en tiempo real desde el navegador. Sin app, sin cuenta, sin nube.',

  'nav.features': 'Funciones',
  'nav.how': 'Cómo funciona',
  'nav.science': 'Para investigadores',
  'nav.rings': 'Anillos',
  'nav.roadmap': 'Hoja de ruta',
  'nav.faq': 'Preguntas',
  'nav.cta': 'Abrir la app',

  'hero.badge': 'Alfa temprana · Código abierto · MIT',
  'hero.title': 'Convierte un anillo inteligente de 20 dólares en un <span class="grad">laboratorio de bioseñales</span>.',
  'hero.subtitle':
    'RingLab se conecta a los anillos Colmi directamente desde el navegador. Frecuencia cardíaca, SpO₂, PPG crudo y movimiento en tiempo real: sin app, sin cuenta, sin nube. Tus datos nunca salen de tu dispositivo.',
  'hero.cta1': 'Abrir la aplicación web',
  'hero.cta2': 'Estrella en GitHub',
  'hero.note': 'Funciona en Chrome, Edge y Opera, en computadora y Android.',
  'hero.mock.status': 'Conectado',
  'hero.mock.hr': 'Frecuencia cardíaca',
  'hero.mock.spo2': 'SpO₂',
  'hero.mock.ppg': 'PPG crudo · en vivo',
  'hero.mock.caption': 'Ilustración',

  'stats.cost': 'costo del hardware',
  'stats.servers': 'servidores o cuentas',
  'stats.models': 'modelos Colmi reconocidos',
  'stats.langs': 'idiomas',

  'problem.eyebrow': 'El problema',
  'problem.title': 'Los datos de un wearable no deberían quedar encerrados en una app.',
  'problem.text':
    'Los anillos inteligentes económicos tienen sensores reales (PPG óptico, SpO₂, acelerómetro), pero sus apps guardan los datos tras cuentas y nubes y solo muestran números pulidos. Investigadores, ingenieros y curiosos no reciben señal cruda, ni exportación, ni forma de comprobar la precisión.',
  'solution.eyebrow': 'La solución',
  'solution.title': 'RingLab abre el sensor.',
  'solution.text':
    'Una aplicación web estática que habla Bluetooth directamente con el anillo, decodifica el protocolo abierto QRing y te da tanto un panel amigable como las señales crudas que hay debajo.',

  'features.title': 'Todo funciona en tu navegador',
  'features.subtitle': 'Un enlace. Sin instalaciones. Sin subir datos.',
  'f1.title': 'Signos vitales en vivo',
  'f1.text': 'Frecuencia cardíaca y SpO₂ en tiempo real, además de pasos, batería y actividad del anillo.',
  'f2.title': 'PPG crudo y movimiento',
  'f2.text': 'Transmite las señales ópticas y del acelerómetro sin procesar, mira la onda en vivo y exporta cada paquete a CSV.',
  'f3.title': 'Prueba de viabilidad del sensor',
  'f3.text': 'Mide la frecuencia de muestreo real, el jitter y la pérdida de paquetes de cada anillo, y compara modelos y firmwares.',
  'f4.title': 'Privado por diseño',
  'f4.text': 'Sin servidor, sin cuenta, sin rastreo. Los datos se quedan en tu navegador hasta que los exportes.',
  'f5.title': 'Conexión resiliente',
  'f5.text': 'Reconexión automática cuando se cae el enlace, con diagnósticos claros cuando algo falla.',
  'f6.title': 'Reconoce el modelo',
  'f6.text': 'Identifica diez modelos Colmi, lee firmware y hardware, y muestra lo que puede hacer cada anillo.',

  'how.title': 'Listo en menos de un minuto',
  'how1.title': 'Abre RingLab',
  'how1.text': 'Entra a la aplicación web en Chrome, Edge u Opera. No hay nada que instalar.',
  'how2.title': 'Empareja tu anillo',
  'how2.text': 'Apaga el Bluetooth del teléfono que usa QRing y elige tu anillo en la ventana Bluetooth del navegador.',
  'how3.title': 'Explora y exporta',
  'how3.text': 'Mira los signos vitales en vivo, graba una sesión de investigación y exporta CSV, EDF o WFDB para tu propio análisis. ¿Aún sin anillo? Prueba el simulador incluido.',

  'science.eyebrow': 'Para ingeniería biomédica',
  'science.title': 'Un banco de pruebas económico para trabajar con bioseñales reales',
  'science.text':
    'Los sistemas de adquisición profesionales cuestan miles de dólares. Un anillo de 20 dólares y una computadora pueden cubrir una parte sorprendente de la docencia y la investigación, siempre que llegues a la señal cruda y conozcas sus límites. RingLab está hecho para medir justamente eso.',
  's1.title': 'Caracteriza el sensor',
  's1.text': 'Frecuencia de muestreo, jitter y pérdidas por modelo y firmware: datos que casi nunca se publican para estos dispositivos.',
  's2.title': 'Análisis del PPG crudo',
  's2.text': 'Frecuencia cardíaca, intervalos entre latidos y respiración obtenidos de la onda PPG.',
  's3.title': 'Artefactos de movimiento',
  's3.text': 'PPG y acelerómetro simultáneos para investigar la eliminación de artefactos y la calidad de la señal.',
  's4.title': 'Formatos de datos abiertos',
  's4.text': 'CSV y JSON, además de EDF y WFDB (PhysioNet) por anillo, con protocolos guiados, marcadores de eventos y sesiones seudonimizadas.',
  'science.available': 'Disponible',
  'science.soon': 'En la hoja de ruta',
  'science.disclaimer':
    'RingLab es una herramienta de investigación y educación, no un dispositivo médico. No lo uses para diagnóstico ni tratamiento.',

  'ai.eyebrow': 'Experimental',
  'ai.title': 'IA en el dispositivo, sin enviar nada a la nube',
  'ai.text':
    'Haz preguntas sobre tu sueño, tu frecuencia cardíaca y tus sesiones con Gemini Nano, el modelo de IA integrado en Chrome de escritorio. Los números se calculan en código; el modelo solo los explica, y nada sale de tu computadora.',
  'ai.q1': '“¿Cómo dormí esta semana?”',
  'ai.q2': '“¿Cambió mi frecuencia cardíaca en reposo?”',
  'ai.q3': '“Resume la sesión de investigación de hoy.”',

  'rings.title': 'Anillos compatibles',
  'rings.subtitle':
    'Los anillos Colmi que usan la app QRing comparten un mismo protocolo abierto. RingLab los reconoce a todos; la validación en hardware está en curso.',
  'rings.model': 'Modelo',
  'rings.temp': 'Temperatura de la piel',
  'rings.accel': 'Acelerómetro',
  'rings.status': 'Estado',
  'rings.pending': 'Reconocido · validación pendiente',
  'rings.yes': 'Sí',
  'rings.no': 'No',
  'rings.unknown': 'Sin confirmar',
  'rings.note':
    'Los anillos que se venden con las apps SmartHealth o Da Rings usan otros protocolos y no son compatibles. Los datos de sensores provienen de proyectos de código abierto y RingLab aún no los ha verificado.',

  'roadmap.title': 'Hoja de ruta',
  'roadmap.subtitle': 'Desarrollado en abierto. Síguelo o contribuye en GitHub.',
  'status.done': 'Hecho',
  'status.next': 'Siguiente',
  'status.planned': 'Planeado',
  'status.beta': 'Beta',
  'r1': 'Aplicación web estática en GitHub Pages',
  'r2': 'Conexión, detección de modelo y reconexión automática',
  'r3': 'Prueba de viabilidad de señales crudas para todos los modelos',
  'r4': 'Fases del sueño, historial de SpO₂, HRV y temperatura',
  'r5': 'Historial local (IndexedDB) y copia de seguridad en CSV/JSON',
  'r6': 'App instalable (PWA) y extensión de Chrome',
  'r7': 'Modo investigación: sesiones, marcadores de eventos, varios anillos a la vez',
  'r8': 'Banco de bioseñales: análisis del PPG crudo y formatos PhysioNet',
  'r9': 'IA en el dispositivo con Gemini Nano',
  'r10': 'Validación en anillos reales, modelo por modelo (R02–R12, Ring 2 Pro)',

  'privacy.title': 'Tu cuerpo, tus datos',
  'privacy.text':
    'RingLab es un sitio estático. No hay servidor al que enviar datos: los paquetes Bluetooth se decodifican dentro de la pestaña del navegador y se guardan solo en tu dispositivo. Exporta cuando quieras, borra cuando quieras.',
  'privacy.p1': 'Sin cuenta',
  'privacy.p2': 'Sin servidor',
  'privacy.p3': 'Sin rastreo',
  'privacy.p4': 'Código abierto',

  'faq.title': 'Preguntas frecuentes',
  'faq.q1': '¿Funciona en iPhone?',
  'faq.a1':
    'Todavía no. Los navegadores de iOS no admiten Web Bluetooth. RingLab funciona en Chrome, Edge y Opera en computadora (Windows, macOS, Linux, ChromeOS) y en Android.',
  'faq.q2': '¿Qué anillo debo comprar?',
  'faq.a2':
    'Cualquier anillo Colmi cuyo manual indique la app QRing: R02, R03, R06, R08, R09, R10, R12 y otros. Verifica la app antes de comprar; algunos anuncios envían otro firmware.',
  'faq.q3': '¿Es un dispositivo médico?',
  'faq.a3': 'No. Es una herramienta de investigación y educación. Las lecturas de wearables económicos son aproximadas.',
  'faq.q4': '¿RingLab está afiliado a Colmi?',
  'faq.a4': 'No. RingLab es un proyecto independiente de código abierto. Colmi es una marca de su titular.',
  'faq.q5': '¿Puedo usar el teléfono y RingLab al mismo tiempo?',
  'faq.a5':
    'El anillo se conecta a un dispositivo a la vez. Apaga el Bluetooth del teléfono (o cierra QRing) antes de emparejarlo con RingLab.',
  'faq.q6': '¿Cuánto cuesta?',
  'faq.a6': 'Nada. RingLab es gratuito y de código abierto bajo la licencia MIT.',

  'cta.title': 'Lleva un laboratorio en el dedo.',
  'cta.text': 'Abre la app, empareja tu anillo y mira tus propias señales crudas en menos de un minuto.',
  'cta.btn': 'Abrir RingLab',
  'cta.ext': 'O instálalo como extensión de Chrome (.zip, cargar descomprimida)',

  'footer.tagline': 'Laboratorio abierto de bioseñales para anillos inteligentes económicos.',
  'footer.credits': 'Construido sobre el trabajo abierto de',
  'footer.disclaimer': 'No es un dispositivo médico. No está afiliado a Colmi.',
  'footer.license': 'Licencia MIT',
};

const pt: Dict = {
  'meta.title': 'RingLab — Transforme um anel inteligente de US$ 20 num laboratório de biossinais',
  'meta.description':
    'App web de código aberto para anéis inteligentes Colmi. Frequência cardíaca, SpO₂, PPG bruto e movimento em tempo real direto no navegador. Sem app, sem conta, sem nuvem.',

  'nav.features': 'Recursos',
  'nav.how': 'Como funciona',
  'nav.science': 'Para pesquisadores',
  'nav.rings': 'Anéis',
  'nav.roadmap': 'Roadmap',
  'nav.faq': 'Dúvidas',
  'nav.cta': 'Abrir o app',

  'hero.badge': 'Alfa inicial · Código aberto · MIT',
  'hero.title': 'Transforme um anel inteligente de US$ 20 num <span class="grad">laboratório de biossinais</span>.',
  'hero.subtitle':
    'O RingLab se conecta aos anéis Colmi direto pelo navegador. Frequência cardíaca, SpO₂, PPG bruto e movimento em tempo real: sem app, sem conta, sem nuvem. Seus dados nunca saem do seu aparelho.',
  'hero.cta1': 'Abrir o app web',
  'hero.cta2': 'Estrela no GitHub',
  'hero.note': 'Funciona no Chrome, Edge e Opera, no computador e no Android.',
  'hero.mock.status': 'Conectado',
  'hero.mock.hr': 'Frequência cardíaca',
  'hero.mock.spo2': 'SpO₂',
  'hero.mock.ppg': 'PPG bruto · ao vivo',
  'hero.mock.caption': 'Ilustração',

  'stats.cost': 'custo do hardware',
  'stats.servers': 'servidores ou contas',
  'stats.models': 'modelos Colmi reconhecidos',
  'stats.langs': 'idiomas',

  'problem.eyebrow': 'O problema',
  'problem.title': 'Dados de wearable não deveriam ficar presos num app de celular.',
  'problem.text':
    'Anéis inteligentes baratos têm sensores de verdade (PPG óptico, SpO₂, acelerômetro), mas os apps oficiais guardam os dados atrás de contas e nuvens e mostram só números prontos. Pesquisadores, engenheiros e curiosos ficam sem sinal bruto, sem exportação e sem como conferir a precisão.',
  'solution.eyebrow': 'A solução',
  'solution.title': 'O RingLab abre o sensor.',
  'solution.text':
    'Um app web estático que fala Bluetooth direto com o anel, decodifica o protocolo aberto QRing e entrega tanto um painel amigável quanto os sinais brutos por trás dele.',

  'features.title': 'Tudo roda no seu navegador',
  'features.subtitle': 'Um link. Nada para instalar. Nenhum dado enviado.',
  'f1.title': 'Sinais vitais ao vivo',
  'f1.text': 'Frequência cardíaca e SpO₂ em tempo real, além de passos, bateria e atividade do anel.',
  'f2.title': 'PPG bruto e movimento',
  'f2.text': 'Receba os sinais ópticos e do acelerômetro sem processamento, veja a onda ao vivo e exporte cada pacote em CSV.',
  'f3.title': 'Teste de viabilidade do sensor',
  'f3.text': 'Meça a taxa de amostragem real, o jitter e a perda de pacotes de cada anel, e compare modelos e firmwares.',
  'f4.title': 'Privado desde a concepção',
  'f4.text': 'Sem servidor, sem conta, sem rastreamento. Os dados ficam no seu navegador até você exportar.',
  'f5.title': 'Conexão resiliente',
  'f5.text': 'Reconexão automática quando o link cai, com diagnósticos claros quando algo dá errado.',
  'f6.title': 'Reconhece o modelo',
  'f6.text': 'Identifica dez modelos Colmi, lê firmware e hardware e mostra o que cada anel consegue fazer.',

  'how.title': 'Funcionando em menos de um minuto',
  'how1.title': 'Abra o RingLab',
  'how1.text': 'Acesse o app web no Chrome, Edge ou Opera. Nada para instalar.',
  'how2.title': 'Pareie seu anel',
  'how2.text': 'Desligue o Bluetooth do celular que usa o QRing e escolha seu anel na janela de Bluetooth do navegador.',
  'how3.title': 'Explore e exporte',
  'how3.text': 'Veja os sinais vitais ao vivo, grave uma sessão de pesquisa e exporte CSV, EDF ou WFDB para a sua própria análise. Ainda sem anel? Experimente o simulador embutido.',

  'science.eyebrow': 'Para engenharia biomédica',
  'science.title': 'Uma bancada de baixo custo para trabalho real com biossinais',
  'science.text':
    'Sistemas de aquisição profissionais custam milhares de dólares. Um anel de US$ 20 e um notebook cobrem uma parte surpreendente do ensino e da pesquisa, desde que você chegue ao sinal bruto e conheça os limites dele. O RingLab foi feito para medir exatamente isso.',
  's1.title': 'Caracterize o sensor',
  's1.text': 'Taxa de amostragem, jitter e perdas por modelo e firmware: números quase nunca publicados para estes aparelhos.',
  's2.title': 'Análise do PPG bruto',
  's2.text': 'Frequência cardíaca, intervalos entre batimentos e respiração extraídos da onda de PPG.',
  's3.title': 'Artefatos de movimento',
  's3.text': 'PPG e acelerômetro simultâneos para pesquisa em remoção de artefatos e qualidade de sinal.',
  's4.title': 'Formatos de dados abertos',
  's4.text': 'CSV e JSON, além de EDF e WFDB (PhysioNet) por anel, com protocolos guiados, marcadores de evento e sessões pseudonimizadas.',
  'science.available': 'Disponível',
  'science.soon': 'No roadmap',
  'science.disclaimer':
    'O RingLab é uma ferramenta de pesquisa e ensino, não um dispositivo médico. Não o use para diagnóstico ou tratamento.',

  'ai.eyebrow': 'Experimental',
  'ai.title': 'IA no próprio aparelho, sem mandar nada para a nuvem',
  'ai.text':
    'Faça perguntas sobre seu sono, sua frequência cardíaca e suas sessões com o Gemini Nano, o modelo de IA embutido no Chrome para computador. Os números são calculados em código; o modelo só os explica, e nada sai do seu computador.',
  'ai.q1': '“Como dormi esta semana?”',
  'ai.q2': '“Minha frequência cardíaca de repouso mudou?”',
  'ai.q3': '“Resuma a sessão de pesquisa de hoje.”',

  'rings.title': 'Anéis compatíveis',
  'rings.subtitle':
    'Os anéis Colmi que usam o app QRing compartilham o mesmo protocolo aberto. O RingLab reconhece todos; a validação em hardware está em andamento.',
  'rings.model': 'Modelo',
  'rings.temp': 'Temperatura da pele',
  'rings.accel': 'Acelerômetro',
  'rings.status': 'Situação',
  'rings.pending': 'Reconhecido · validação pendente',
  'rings.yes': 'Sim',
  'rings.no': 'Não',
  'rings.unknown': 'Não confirmado',
  'rings.note':
    'Anéis vendidos com os apps SmartHealth ou Da Rings usam outros protocolos e não são suportados. Os dados de sensores vêm de projetos de código aberto e ainda não foram verificados pelo RingLab.',

  'roadmap.title': 'Roadmap',
  'roadmap.subtitle': 'Desenvolvido de forma aberta. Acompanhe ou contribua no GitHub.',
  'status.done': 'Feito',
  'status.next': 'Próximo',
  'status.planned': 'Planejado',
  'status.beta': 'Beta',
  'r1': 'App web estático no GitHub Pages',
  'r2': 'Conexão, detecção de modelo e reconexão automática',
  'r3': 'Teste de viabilidade de sinais brutos para todos os modelos',
  'r4': 'Fases do sono, histórico de SpO₂, HRV e temperatura',
  'r5': 'Histórico local (IndexedDB) e backup em CSV/JSON',
  'r6': 'App instalável (PWA) e extensão do Chrome',
  'r7': 'Modo pesquisa: sessões, marcadores de evento, vários anéis ao mesmo tempo',
  'r8': 'Bancada de biossinais: análise do PPG bruto e formatos PhysioNet',
  'r9': 'IA no aparelho com Gemini Nano',
  'r10': 'Validação em anéis reais, modelo a modelo (R02–R12, Ring 2 Pro)',

  'privacy.title': 'Seu corpo, seus dados',
  'privacy.text':
    'O RingLab é um site estático. Não existe servidor para onde enviar dados: os pacotes Bluetooth são decodificados dentro da aba do navegador e guardados só no seu aparelho. Exporte quando quiser, apague quando quiser.',
  'privacy.p1': 'Sem conta',
  'privacy.p2': 'Sem servidor',
  'privacy.p3': 'Sem rastreamento',
  'privacy.p4': 'Código aberto',

  'faq.title': 'Perguntas frequentes',
  'faq.q1': 'Funciona no iPhone?',
  'faq.a1':
    'Ainda não. Os navegadores do iOS não têm Web Bluetooth. O RingLab funciona no Chrome, Edge e Opera no computador (Windows, macOS, Linux, ChromeOS) e no Android.',
  'faq.q2': 'Qual anel devo comprar?',
  'faq.a2':
    'Qualquer anel Colmi cujo manual indique o app QRing: R02, R03, R06, R08, R09, R10, R12 e outros. Confira o app antes de comprar; alguns anúncios enviam outro firmware.',
  'faq.q3': 'É um dispositivo médico?',
  'faq.a3': 'Não. É uma ferramenta de pesquisa e ensino. Leituras de wearables baratos são aproximadas.',
  'faq.q4': 'O RingLab tem ligação com a Colmi?',
  'faq.a4': 'Não. O RingLab é um projeto independente de código aberto. Colmi é marca do seu respectivo dono.',
  'faq.q5': 'Posso usar o celular e o RingLab ao mesmo tempo?',
  'faq.a5':
    'O anel conecta a um aparelho por vez. Desligue o Bluetooth do celular (ou feche o QRing) antes de parear com o RingLab.',
  'faq.q6': 'Quanto custa?',
  'faq.a6': 'Nada. O RingLab é gratuito e de código aberto, sob a licença MIT.',

  'cta.title': 'Um laboratório no seu dedo.',
  'cta.text': 'Abra o app, pareie seu anel e veja seus próprios sinais brutos em menos de um minuto.',
  'cta.btn': 'Abrir o RingLab',
  'cta.ext': 'Ou instale como extensão do Chrome (.zip, carregar sem compactação)',

  'footer.tagline': 'Laboratório aberto de biossinais para anéis inteligentes de baixo custo.',
  'footer.credits': 'Construído sobre o trabalho aberto de',
  'footer.disclaimer': 'Não é dispositivo médico. Sem ligação com a Colmi.',
  'footer.license': 'Licença MIT',
};

export const MESSAGES: Record<Lang, Dict> = { en, es, 'pt-BR': pt };
