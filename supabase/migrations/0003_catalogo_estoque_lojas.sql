-- MVP do orçamento: catálogo de serviços, estoque do dono, lojas de peças (simuladas) e
-- itens do orçamento na OS. Rode uma vez no SQL Editor de cada projeto (app e teste),
-- depois do 0002. As contas de dinheiro ficam em packages/shared/src/services.ts.

-- 1. Imposto da assistência, em % sobre o valor cobrado (configurável; padrão 6%).
alter table public.assistencias
  add column imposto_percent numeric(5, 2) not null default 6
    check (imposto_percent >= 0 and imposto_percent < 100);

-- 2. Catálogo de serviços. preco_fixo null = usa o preço sugerido pela conta.
create table public.catalogo_servicos (
  id uuid primary key default gen_random_uuid(),
  assistencia_id uuid not null default public.minha_assistencia_id()
    references public.assistencias (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  mao_de_obra numeric(12, 2) not null check (mao_de_obra >= 0),
  insumos numeric(12, 2) not null default 0 check (insumos >= 0),
  margem_percent numeric(6, 2) not null default 0 check (margem_percent >= 0),
  preco_fixo numeric(12, 2) check (preco_fixo > 0),
  criado_em timestamptz not null default now(),
  unique (assistencia_id, nome)
);

-- 3. Estoque de peças do dono.
create table public.estoque_pecas (
  id uuid primary key default gen_random_uuid(),
  assistencia_id uuid not null default public.minha_assistencia_id()
    references public.assistencias (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  quantidade integer not null default 0 check (quantidade >= 0),
  custo_unitario numeric(12, 2) not null check (custo_unitario >= 0),
  criado_em timestamptz not null default now(),
  unique (assistencia_id, nome)
);

-- 4. Ofertas das lojas de peças. No MVP são lojas simuladas, iguais para todas as
-- assistências: todo dono logado lê, ninguém altera pela API.
create table public.lojas_ofertas (
  id uuid primary key default gen_random_uuid(),
  loja text not null,
  peca text not null,
  preco numeric(12, 2) not null check (preco > 0),
  preco_promocional numeric(12, 2) check (preco_promocional > 0 and preco_promocional < preco)
);

-- 5. Itens do orçamento na OS (formato BudgetItem de packages/shared/src/types.ts, validado
-- com Zod no app) e a data de conclusão, para as análises por período.
alter table public.ordens_servico
  add column itens_orcamento jsonb not null default '[]'::jsonb
    check (jsonb_typeof(itens_orcamento) = 'array'),
  add column concluido_em timestamptz;

-- Marca a data ao concluir e limpa se a OS voltar de Concluído. No insert, mantém a data
-- enviada (usada pelos dados de exemplo).
create function public.marcar_concluido_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'Concluído' then
    if tg_op = 'INSERT' then
      new.concluido_em := coalesce(new.concluido_em, now());
    elsif old.status <> 'Concluído' then
      new.concluido_em := now();
    end if;
  else
    new.concluido_em := null;
  end if;
  return new;
end;
$$;

create trigger marcar_concluido_em
  before insert or update of status on public.ordens_servico
  for each row execute function public.marcar_concluido_em();

create index ordens_servico_concluido_idx on public.ordens_servico (assistencia_id, concluido_em);

-- 6. Row Level Security (ADR 0002).
alter table public.catalogo_servicos enable row level security;
alter table public.estoque_pecas enable row level security;
alter table public.lojas_ofertas enable row level security;

create policy "dono lê o próprio catálogo"
  on public.catalogo_servicos for select to authenticated
  using (assistencia_id = public.minha_assistencia_id());
create policy "dono cria no próprio catálogo"
  on public.catalogo_servicos for insert to authenticated
  with check (assistencia_id = public.minha_assistencia_id());
create policy "dono altera o próprio catálogo"
  on public.catalogo_servicos for update to authenticated
  using (assistencia_id = public.minha_assistencia_id())
  with check (assistencia_id = public.minha_assistencia_id());
create policy "dono apaga do próprio catálogo"
  on public.catalogo_servicos for delete to authenticated
  using (assistencia_id = public.minha_assistencia_id());

create policy "dono lê o próprio estoque"
  on public.estoque_pecas for select to authenticated
  using (assistencia_id = public.minha_assistencia_id());
create policy "dono cria no próprio estoque"
  on public.estoque_pecas for insert to authenticated
  with check (assistencia_id = public.minha_assistencia_id());
create policy "dono altera o próprio estoque"
  on public.estoque_pecas for update to authenticated
  using (assistencia_id = public.minha_assistencia_id())
  with check (assistencia_id = public.minha_assistencia_id());
create policy "dono apaga do próprio estoque"
  on public.estoque_pecas for delete to authenticated
  using (assistencia_id = public.minha_assistencia_id());

create policy "dono logado lê as ofertas das lojas"
  on public.lojas_ofertas for select to authenticated
  using (true);

-- 7. Lojas simuladas (nomes fictícios).
insert into public.lojas_ofertas (loja, peca, preco, preco_promocional) values
  ('InfoPeças Centro', 'SSD 240GB', 150.00, null),
  ('Mega Hardware',    'SSD 240GB', 160.00, 139.00),
  ('TechShop Online',  'SSD 240GB', 145.00, null),
  ('InfoPeças Centro', 'SSD 480GB', 240.00, 219.00),
  ('TechShop Online',  'SSD 480GB', 235.00, null),
  ('Mega Hardware',    'Memória 8GB DDR4', 135.00, null),
  ('TechShop Online',  'Memória 8GB DDR4', 129.00, 115.00),
  ('InfoPeças Centro', 'Fonte 500W', 220.00, null),
  ('Mega Hardware',    'Fonte 500W', 249.00, 199.00),
  ('TechShop Online',  'Cooler processador', 59.00, null),
  ('InfoPeças Centro', 'Cooler processador', 55.00, 45.00),
  ('Mega Hardware',    'Bateria notebook', 189.00, null),
  ('TechShop Online',  'Teclado notebook', 95.00, 79.00),
  ('InfoPeças Centro', 'HD 1TB', 280.00, null),
  ('Mega Hardware',    'Pasta térmica', 25.00, 19.00);

-- 8. Dados de exemplo para a demo: catálogo, estoque e 24 OS concluídas nos últimos 3
-- meses. Roda com o login do dono (security invoker): o Row Level Security vale, e tudo
-- entra na assistência dele. Só funciona com o catálogo vazio.
create function public.carregar_dados_exemplo()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  minha uuid := public.minha_assistencia_id();
  imposto numeric;
  h record;
  svc record;
  preco numeric;
  itens jsonb;
  total numeric;
begin
  if minha is null then
    raise exception 'Entre com a conta da assistência';
  end if;
  if exists (select 1 from public.catalogo_servicos where assistencia_id = minha) then
    raise exception 'Os dados de exemplo já foram carregados';
  end if;

  select imposto_percent into imposto from public.assistencias where id = minha;

  insert into public.catalogo_servicos (nome, mao_de_obra, insumos, margem_percent) values
    ('Formatação com backup', 90, 5, 20),
    ('Formatação sem backup', 70, 3, 20),
    ('Limpeza interna', 60, 8, 20),
    ('Troca de pasta térmica', 40, 10, 20),
    ('Instalação de programas', 40, 0, 20),
    ('Troca de SSD', 50, 2, 20),
    ('Troca de memória', 30, 0, 20),
    ('Remoção de vírus', 60, 0, 20),
    ('Reparo de placa', 150, 15, 30);

  insert into public.estoque_pecas (nome, quantidade, custo_unitario) values
    ('SSD 240GB', 2, 140),
    ('Memória 8GB DDR4', 3, 120),
    ('Cooler processador', 1, 45),
    ('Pasta térmica', 6, 15),
    ('Fonte 500W', 0, 190);

  for h in
    select * from (values
      ('Padaria Pão Quente', 'Computador do caixa', 'Lento ao abrir o sistema', 'Formatação com backup', null, 0, 0, 88),
      ('Escritório Contábil Lima', 'Notebook Dell', 'Esquentando muito', 'Limpeza interna', null, 0, 0, 84),
      ('Mercadinho Bom Preço', 'PC do estoque', 'HD com barulho', 'Troca de SSD', 'SSD 240GB', 1, 140, 80),
      ('Ana Souza', 'Notebook Lenovo', 'Vírus e propagandas', 'Remoção de vírus', null, 0, 0, 77),
      ('Farmácia Vida', 'Computador do balcão', 'Muito lento', 'Formatação sem backup', null, 0, 0, 73),
      ('Carlos Mendes', 'PC gamer', 'Desliga sozinho', 'Troca de pasta térmica', null, 0, 0, 70),
      ('Escola Aprender', 'Laboratório PC 03', 'Lento', 'Troca de memória', 'Memória 8GB DDR4', 1, 120, 66),
      ('Padaria Pão Quente', 'Notebook do gerente', 'Esquentando', 'Limpeza interna', null, 0, 0, 61),
      ('Oficina do Zé', 'Computador', 'Precisa de programas', 'Instalação de programas', null, 0, 0, 57),
      ('Joana Lima', 'Notebook Acer', 'Não liga', 'Reparo de placa', null, 0, 0, 52),
      ('Mercadinho Bom Preço', 'PC do caixa 2', 'Muito lento', 'Formatação com backup', null, 0, 0, 47),
      ('Restaurante Sabor', 'Computador', 'Lento e esquentando', 'Limpeza interna', null, 0, 0, 43),
      ('Escritório Contábil Lima', 'PC da recepção', 'HD falhando', 'Troca de SSD', 'SSD 240GB', 1, 145, 38),
      ('Pedro Alves', 'Notebook Samsung', 'Vírus', 'Remoção de vírus', null, 0, 0, 34),
      ('Farmácia Vida', 'Notebook', 'Esquentando', 'Troca de pasta térmica', null, 0, 0, 30),
      ('Escola Aprender', 'Laboratório PC 07', 'Lento', 'Formatação sem backup', null, 0, 0, 26),
      ('Clínica Sorriso', 'Computador', 'Desliga sozinho', 'Limpeza interna', 'Cooler processador', 1, 45, 21),
      ('Ana Souza', 'Notebook Lenovo', 'Programas novos', 'Instalação de programas', null, 0, 0, 17),
      ('Oficina do Zé', 'Notebook', 'Não liga', 'Reparo de placa', null, 0, 0, 13),
      ('Padaria Pão Quente', 'Computador do caixa', 'Lento', 'Troca de memória', 'Memória 8GB DDR4', 1, 115, 10),
      ('Restaurante Sabor', 'PC do caixa', 'Muito lento', 'Formatação com backup', null, 0, 0, 7),
      ('Clínica Sorriso', 'Notebook', 'Esquentando', 'Limpeza interna', null, 0, 0, 5),
      ('Marcos Rocha', 'PC gamer', 'Esquentando', 'Troca de pasta térmica', null, 0, 0, 3),
      ('Mercadinho Bom Preço', 'Notebook', 'Vírus', 'Remoção de vírus', null, 0, 0, 1)
    ) as t(cliente, equipamento, problema, servico, peca, quantidade, custo, dias_atras)
  loop
    select * into svc from public.catalogo_servicos
      where assistencia_id = minha and nome = h.servico;

    -- Mesma conta do suggestedPrice (packages/shared/src/services.ts).
    preco := round((svc.mao_de_obra + svc.insumos) * (1 + svc.margem_percent / 100)
      / (1 - imposto / 100), 2);
    itens := jsonb_build_array(jsonb_build_object(
      'kind', 'service', 'name', svc.nome, 'price', preco, 'suppliesCost', svc.insumos));
    total := preco;

    if h.peca is not null then
      itens := itens || jsonb_build_array(jsonb_build_object(
        'kind', 'part', 'name', h.peca, 'quantity', h.quantidade,
        'unitCost', h.custo, 'source', 'estoque'));
      total := total + h.quantidade * h.custo;
    end if;

    insert into public.ordens_servico (
      cliente, equipamento, problema, diagnostico, servico_realizado, orcamento, status,
      itens_orcamento, criado_em, concluido_em
    ) values (
      h.cliente, h.equipamento, h.problema, h.problema, h.servico, total, 'Concluído',
      itens, now() - (h.dias_atras + 2) * interval '1 day', now() - h.dias_atras * interval '1 day'
    );
  end loop;
end;
$$;

revoke execute on function public.carregar_dados_exemplo() from public, anon;
grant execute on function public.carregar_dados_exemplo() to authenticated;
revoke execute on function public.marcar_concluido_em() from public, anon, authenticated;
