-- Resumo do orçamento gravado na OS (total já fica em orcamento). A conta é feita no
-- código (calculateBudget, applyBudget em packages/shared/src/services.ts) e gravada ao
-- salvar: o orçamento salvo não muda se o catálogo mudar depois, e os relatórios somam
-- direto no banco. Rode no SQL Editor de cada projeto (app e teste), depois do 0003.

alter table public.ordens_servico
  add column custos_orcamento numeric(12, 2),
  add column imposto_orcamento numeric(12, 2),
  add column lucro_orcamento numeric(12, 2);

-- Preenche as OS que já têm itens (ex.: dados de exemplo carregados com a 0003).
update public.ordens_servico os
set custos_orcamento = (
  select coalesce(sum(case
    when item ->> 'kind' = 'service' then (item ->> 'suppliesCost')::numeric
    else (item ->> 'unitCost')::numeric * (item ->> 'quantity')::numeric
  end), 0)
  from jsonb_array_elements(os.itens_orcamento) as item
)
where jsonb_array_length(os.itens_orcamento) > 0
  and os.orcamento is not null;

update public.ordens_servico os
set
  imposto_orcamento = round(os.orcamento * a.imposto_percent / 100, 2),
  lucro_orcamento = os.orcamento - os.custos_orcamento - round(os.orcamento * a.imposto_percent / 100, 2)
from public.assistencias a
where a.id = os.assistencia_id
  and os.custos_orcamento is not null;

-- Dados de exemplo passam a gravar o resumo também.
create or replace function public.carregar_dados_exemplo()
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
  custos numeric;
  valor_imposto numeric;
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
    custos := svc.insumos;

    if h.peca is not null then
      itens := itens || jsonb_build_array(jsonb_build_object(
        'kind', 'part', 'name', h.peca, 'quantity', h.quantidade,
        'unitCost', h.custo, 'source', 'estoque'));
      total := total + h.quantidade * h.custo;
      custos := custos + h.quantidade * h.custo;
    end if;

    -- Mesma conta do calculateBudget.
    valor_imposto := round(total * imposto / 100, 2);

    insert into public.ordens_servico (
      cliente, equipamento, problema, diagnostico, servico_realizado, orcamento, status,
      itens_orcamento, custos_orcamento, imposto_orcamento, lucro_orcamento,
      criado_em, concluido_em
    ) values (
      h.cliente, h.equipamento, h.problema, h.problema, h.servico, total, 'Concluído',
      itens, custos, valor_imposto, total - custos - valor_imposto,
      now() - (h.dias_atras + 2) * interval '1 day', now() - h.dias_atras * interval '1 day'
    );
  end loop;
end;
$$;
