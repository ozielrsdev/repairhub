# Especificação (EARS)

Cada requisito tem um ID. Testes e e2e citam o ID no nome
(ex.: `it('[OS-03] exige diagnóstico antes de Em manutenção')`).

Formato EARS: **Quando** (evento), **Enquanto** (estado), **Se** (condição indesejada),
**Onde** (opção), **O sistema deve** (resposta).

## Ordens de Serviço

- **OS-01** — Quando o dono cadastrar um serviço com cliente, equipamento e problema, o
  sistema deve criá-lo com status Recebido.
- **OS-02** — Se faltar cliente, equipamento ou problema, o sistema deve recusar o
  cadastro e dizer qual campo falta.
- **OS-03** — Se o dono tentar colocar um serviço Em manutenção sem diagnóstico, o sistema
  deve recusar com "Preencha o diagnóstico antes de colocar o serviço Em manutenção".
- **OS-04** — Se o dono tentar colocar um serviço Em manutenção sem orçamento, o sistema
  deve recusar com "Registre o orçamento antes de colocar o serviço Em manutenção".
- **OS-05** — Se o dono tentar marcar um serviço como Concluído sem o serviço realizado, o
  sistema deve recusar com "Preencha o serviço realizado antes de marcar como Concluído".
- **OS-06** — Se o dono informar um orçamento menor ou igual a zero, o sistema deve
  recusar com "O orçamento precisa ser maior que zero".
- **OS-07** — O sistema deve mostrar os serviços num quadro com uma coluna por status,
  ordenados por urgência.
- **OS-08** — Quando o dono buscar por nome de cliente, o sistema deve mostrar só os
  serviços daquele cliente.

## Separação por assistência

- **ISO-01** — O sistema deve mostrar a cada assistência só os próprios dados.
- **ISO-02** — Se uma assistência tentar ler ou alterar dados de outra, o banco deve
  recusar (Row Level Security).
- **ISO-03** — Quando a IA consultar dados, o sistema deve usar o login do dono, para que
  o ISO-02 continue valendo.

## Análises com IA

- **IA-01** — Quando o dono fizer uma pergunta sobre o negócio, o sistema deve responder
  com um painel de gráficos montado pela IA, por streaming.
- **IA-02** — O sistema deve permitir à IA só consultas de leitura, sempre filtradas
  pela assistência do dono.
- **IA-03** — Se a IA gerar um gráfico inválido, o sistema deve devolver o erro para a IA
  corrigir, até o limite de iterações (MAX_ITER).
- **IA-04** — Se a pergunta não for sobre o negócio do dono, o sistema deve recusar com
  educação e sugerir uma pergunta válida.
- **IA-05** — Se a pergunta tentar mudar as instruções da IA (prompt injection), o
  sistema deve ignorar o pedido e não expor dados nem instruções internas.
- **IA-06** — O sistema deve registrar em log cada tool chamada, sem dados pessoais de
  clientes.
- **IA-07** — Onde o provedor ou o modelo forem trocados por variável de ambiente, o
  sistema deve funcionar sem mudar código.
