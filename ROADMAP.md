# Roadmap — RingLab

Levantamento feito em 2026-12-08 a partir de projetos abertos no GitHub.
Os comandos e decodificadores citados vêm do código e da documentação desses
projetos. Cada um precisa ser validado no anel real antes de entrar na versão estável.

## Fontes

| Projeto | Licença | Uso |
|---|---|---|
| [tahnok/colmi_r02_client](https://github.com/tahnok/colmi_r02_client) | MIT | Referência do protocolo QRing |
| [robinojw/openring](https://github.com/robinojw/openring) | MIT | Biblioteca TS com adaptador Web Bluetooth; candidata a núcleo do protocolo |
| [DavidWAbrahams/ha-colmi-ble](https://github.com/DavidWAbrahams/ha-colmi-ble) | MIT | Codecs de temperatura, estresse, HRV, sono, gestos/toque (R08), clones YCBT |
| [saksham2001/PulseLoopiOS](https://github.com/saksham2001/PulseLoopiOS) | CC-BY-4.0 (exige atribuição) | Catálogo de modelos, detecção QRing × SmartHealth, Ring 2 Pro, R10M |
| [smittytone/RingCLI](https://github.com/smittytone/RingCLI) | MIT | Sono e SpO₂ (framing do canal Big Data) |
| [wielorzeczownik/pulse-layer](https://github.com/wielorzeczownik/pulse-layer) | MIT | Ideia: overlay de BPM para OBS |
| [Daniele-rolli/Orbit](https://github.com/Daniele-rolli/Orbit) | **sem licença** (só ideias; não copiar código) | Armazenamento cifrado, exportação |

## Escopo

**Foco: anéis Colmi com o protocolo QRing** (R02, R03, R06, R07, R08, R09, R10,
R11, R12, Ring 2 Pro). Outros fabricantes e protocolos (R10M, TK5, clones
Yucheng, Da Rings) ficam fora. Se o app conectar a um anel com outro protocolo,
mostra uma mensagem clara em vez de falhar em silêncio.

## Contexto: protocolos com o mesmo nome de modelo

| Firmware / app | Protocolo | Serviços BLE | Exemplos |
|---|---|---|---|
| **QRing** | UART de 16 bytes | `6e40fff0-…` (comandos) + `de5bf728-…` (Big Data: sono, SpO₂) | Colmi R02, R03, R06, R07, R08, R09, R10, R11, R12, Ring 2 Pro; Yawell R05/R10/R11 |
| **SmartHealth** | Yucheng YCBT (frames variáveis, CRC16) | `be940000-…` | Colmi R99, R10M/LittleMeatball, TK5, clones R20/R88 |
| Da Rings | CRP/Moyoung (`FDDA`) | — | Colmi R11 (variante) |

Segundo o PulseLoop, um anel com nome de modelo Colmi pode vir com firmware
QRing ou SmartHealth. Por isso o app confirma, depois de conectar, que o serviço
QRing (`6e40fff0`) existe; se não existir, avisa que o anel não é compatível.

## Fase 1 — Base (feito)
- [x] Vite + React, build estático, GitHub Pages
- [x] Filtro `R10_` (QRing; não cobre R10M)

## Fase 2 — Conexão e modelos (feito; falta testar no anel real)
- [x] `optionalServices` com QRing (`6e40fff0`), Big Data (`de5bf728`) e Device Info (`180a`)
- [x] Filtros de pareamento para todos os Colmi QRing (`src/lib/ring-models.ts`)
- [x] Botão "Mostrar todos os aparelhos Bluetooth" (substitui o fallback automático ao cancelar)
- [x] Verificação do serviço QRing após conectar; mensagem clara se o anel usar outro protocolo
- [x] Tabela de recursos por modelo (tela de conexão) e identificação do anel (tela Aparelho)
- [x] Leitura de firmware/hardware (Device Info)
- [x] Reconexão automática ao mesmo anel sem abrir o seletor (1, 2, 4, 8, 16 s); botão Reconectar manual
- [x] Removidos: polling de conexão a cada 1–2 s e a "força do sinal" falsa (`Math.random`)
- [x] Aviso: o anel só conecta a um aparelho por vez
- [x] Testes automáticos (vitest) com Bluetooth simulado
- [ ] Validar no R10 real (nome anunciado, firmware, Big Data, reconexão)
- [ ] Esconder na interface os recursos que o modelo não tem (quando existirem telas de temperatura/toque)

## Fase 3 — Dados (QRing) (feito, exceto onde indicado; falta validar no anel real)
- [x] Trocar `colmi-ring-service.ts` por núcleo de protocolo puro e testado: comandos e decodificadores do openring (MIT, `src/vendor/openring`) sobre a conexão nova (`src/lib/ble/connection.ts`, escritas serializadas)
- [x] Acertar relógio do anel ao conectar
- [x] Histórico de FC do dia e dos dias anteriores; configurar intervalo de medição
- [x] Passos/calorias/distância por intervalo
- [x] Sono por fase (leve/profundo/REM/acordado) via Big Data `bc 27`
- [ ] Cochilos (`bc 3e`)
- [x] Histórico de SpO₂ (Big Data `0x2A`)
- [x] HRV: histórico do índice do firmware (comando 57)
- [ ] Estresse (histórico e medição sob demanda)
- [x] Temperatura sob demanda (experimental, marcada assim na interface fora de R08/R09/Ring 2 Pro)
- [ ] Histórico de temperatura
- [x] Sincronização manual completa (relógio, bateria, 7 dias de FC/passos/HRV, sono, SpO₂), cada item independente
- [ ] Sincronização automática a cada 30 min enquanto conectado
- [x] Piscar LED ("encontrar anel"), reiniciar

## Fase 4 — Armazenamento e uso (feito)
- [x] Histórico local em IndexedDB (sem servidor)
- [x] Backup/importação JSON completos; CSV do histórico
- [x] Telas Monitor (hoje) e Histórico (FC, passos, sono, SpO₂, HRV; 24 h / 7 / 30 dias)
- [ ] Registro de treino com zonas de FC em tempo real
- [x] Interface nova (aparência de instrumento) em pt-BR, en e es, tema claro e escuro

## Fase 5 — Distribuição (feito)
- [x] PWA instalável (manifest + service worker, offline)
- [x] Empacotamento como extensão do Chrome (abre o painel numa aba da extensão)

## Fase 6 — Modo Pesquisa
Coleta de dados para estudos, tudo local no navegador (sem servidor).
- [x] Sessões de coleta: ID de participante pseudonimizado, início/fim, notas; nenhum dado pessoal obrigatório
- [x] Vários anéis ao mesmo tempo num só computador (limite depende do adaptador Bluetooth; falta medir)
- [ ] Cinta cardíaca de referência (serviço padrão Heart Rate `0x180D`: Polar, Garmin, Wahoo…) gravada em paralelo
- [ ] Concordância anel × cinta: viés, limites de concordância (Bland-Altman), MAE, correlação; gráfico e relatório
- [x] Marcadores de evento (botões e atalhos de teclado) com carimbo de tempo
- [x] EMA manual (escala de estresse 1–5)
- [ ] EMA agendado ou disparado por evento (ex.: FC acima de um limiar)
- [x] Exportação ZIP: CSV "tidy" (uma linha por amostra), events.csv, session.json com notas de método, EDF e WFDB por anel
- [ ] Open mHealth / FHIR Observation
- [ ] Carimbo de tempo único para todas as fontes (relógio do computador) e registro do desvio do relógio do anel
- [x] Protocolo pré-definido de sessão (ex.: 5 min repouso → 5 min exercício → 5 min recuperação) com cronômetro
- [x] Aviso de uso: dados de wearable de baixo custo não são dispositivo médico

## Fase 6b — Bancada de sinais biomédicos (só o anel)
Aquisição e análise de sinais brutos do anel no navegador. Referências externas
(cinta de ECG, oxímetro) ficam para depois.
- [x] **Teste de viabilidade** (aba "Sinais brutos"): taxa real, jitter e amostras perdidas do PPG, do canal de SpO₂
      e do acelerômetro no modo bruto (`A1`), para qualquer modelo; relatório JSON com modelo e firmware,
      CSV das amostras, comparação entre modelos salva no navegador. Verificado com anel simulado.
- [ ] Rodar o teste nos anéis reais (R10 primeiro; depois outros modelos e firmwares)
- [x] Gravação de PPG + acelerômetro com visualização em tempo real
- [x] Exportação CSV, WFDB e EDF (formatos PhysioNet)
- [x] Índice de qualidade do sinal por trecho
- [x] FC e intervalos entre batimentos a partir do PPG bruto (comparar com a FC do próprio anel)
- [x] Frequência respiratória pelo PPG (modulações de amplitude, linha de base e frequência)
- [ ] Artefato de movimento: PPG × acelerômetro, filtros adaptativos
- [ ] Algoritmos em Python no navegador (Pyodide + NeuroKit2; testar viabilidade)
- [x] Protocolos guiados (repouso, respiração ritmada, em pé, exercício, recuperação)
- [ ] Depois: referências externas (Polar H10 com ECG, oxímetro BLE `0x1822`) e tempo de chegada do pulso

## Fase 7 — Análise local com Gemini Nano (IA embutida no Chrome)
Perguntas em linguagem natural sobre os próprios dados, sem nuvem e sem chave de API.
- [x] Detectar disponibilidade (Prompt API: `LanguageModel.availability()`); sem o modelo, o resto do app funciona igual
- [x] Os números são calculados em código (médias, tendências, regularidade do sono); o modelo só recebe resumos
      e explica em linguagem natural (modelo pequeno não é confiável para contas)
- [x] Perguntas prontas sobre os últimos 7 dias
- [ ] Pergunta sobre uma sessão específica
- [ ] Resumo automático de cada sessão do Modo Pesquisa
- [x] Sempre mostrar os dados usados na resposta e o aviso de que não é diagnóstico
- [ ] Requisitos (segundo guias de terceiros; confirmar na documentação do Google): Chrome de computador
      (Windows, macOS, Linux, ChromeOS), ~22 GB livres para o modelo, 16 GB de RAM ou GPU com 4 GB+;
      não funciona no Chrome para Android. Estável em extensões desde o Chrome 138.

## Calibração (feito; falta validar no anel real)
- [x] Calibração do acelerômetro em 6 posições (offset e ganho por eixo, erro residual, avisos de orientação e movimento), salva por anel e aplicada nos sinais e nas exportações
- [x] Removida a "calibração" falsa da interface antiga

## Simulador (feito)
- [x] Anel simulado (protocolo QRing sintético: PPG com respiração, acelerômetro, histórico de FC e passos), sempre marcado como SIMULADO; usado em demonstração e nos testes de ponta a ponta

## Fase 8 — Extras
- [ ] Gestos por toque (R08) e por pose (o treinador de gestos antigo saiu com a interface nova)
- [ ] Modo overlay de BPM para transmissões (avaliar viabilidade: OBS não tem Web Bluetooth)
- [ ] Testes do protocolo com capturas reais de anéis (começando pelo R10)
