# openring (cópia incorporada)

Código de protocolo de [robinojw/openring](https://github.com/robinojw/openring), licença MIT
(ver `LICENSE`), commit `c406e2bb6e5a9c429c73b7593d8baaa92579f0b1` (2026-06-17).

Incorporado sem alterações de lógica: `protocol/`, `client/` e os testes em `test/`
(apenas os caminhos de import dos testes foram ajustados). Os adaptadores Bluetooth do
openring não foram copiados; o RingLab usa a própria camada de conexão
(`src/lib/ble/connection.ts`), que implementa a interface `Transport`.

Atenção: o pacote `openring` publicado no npm é outro projeto, sem relação com este.
