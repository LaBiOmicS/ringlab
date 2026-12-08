/**
 * Avisos legíveis por máquina, para a interface traduzir (pt-BR/en/es).
 * `code` é estável; `params` traz os números usados na mensagem.
 */
export interface Notice {
  code: string;
  params?: Record<string, number>;
}
