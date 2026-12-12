ALTER TABLE public.fornecedores ADD COLUMN valor_pallet numeric CHECK (valor_pallet IS NULL OR valor_pallet >= 0), ADD COLUMN valor_carrada numeric CHECK (valor_carrada IS NULL OR valor_carrada >= 0);
UPDATE public.fornecedores SET valor_pallet = 200, valor_carrada = 800 WHERE cnpj = '10329901000185';

ALTER TABLE public.cobrancas ADD COLUMN extras jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE public.frete_pallets (
  nota_id uuid PRIMARY KEY REFERENCES public.notas_fiscais(id) ON DELETE CASCADE,
  pallets numeric CHECK (pallets IS NULL OR pallets > 0),
  valor_pallet numeric CHECK (valor_pallet IS NULL OR valor_pallet >= 0),
  descarga numeric NOT NULL DEFAULT 0 CHECK (descarga >= 0),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.frete_pallets TO authenticated;
GRANT ALL ON public.frete_pallets TO service_role;
ALTER TABLE public.frete_pallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY frete_pallets_read ON public.frete_pallets FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));

CREATE OR REPLACE FUNCTION private.prepare_freight(_nota uuid, _motivo text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n notas_fiscais; f uuid; t tabelas_frete; km numeric; mem jsonb; mem0 jsonb; calc uuid; st text; regras jsonb; candidates int; city text; destination_uf text; peso numeric; peso_bruto numeric; dev numeric:=0; desconta boolean; billed boolean; pal frete_pallets; por_pallet boolean;
BEGIN
  PERFORM 1 FROM cargas_entrada WHERE id=(SELECT carga_entrada_id FROM notas_fiscais WHERE id=_nota) FOR UPDATE;
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
  IF EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=_nota AND estado_frete IN ('conferido','pronto_faturamento','faturado')) THEN RAISE EXCEPTION 'Frete fechado: recálculo bloqueado'; END IF;
  SELECT id, desconta_devolucao_frete INTO f, desconta FROM fornecedores WHERE cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g');
  city:=coalesce(nullif(n.destino_entrega_cidade,''),n.cidade); destination_uf:=coalesce(nullif(n.destino_entrega_uf,''),n.uf);
  peso_bruto:=coalesce(n.peso_frete,n.peso); peso:=peso_bruto;
  SELECT * INTO pal FROM frete_pallets WHERE nota_id=_nota AND pallets IS NOT NULL AND valor_pallet IS NOT NULL;
  por_pallet:=FOUND;
  IF coalesce(desconta,false) AND NOT por_pallet THEN
    SELECT coalesce(sum(peso_devolvido),0) INTO dev FROM devolucoes WHERE nota_origem_id=_nota AND peso_devolvido IS NOT NULL;
    peso:=greatest(peso_bruto-dev,0);
  END IF;
  IF por_pallet THEN
    NULL;
  ELSIF n.tabela_frete_id IS NOT NULL THEN
    SELECT * INTO t FROM tabelas_frete WHERE id=n.tabela_frete_id AND fornecedor_id=f AND ativo AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date));
  ELSE
    SELECT count(*) INTO candidates FROM (SELECT DISTINCT ON (nome) * FROM tabelas_frete WHERE fornecedor_id=f AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date)) ORDER BY nome,versao DESC,created_at DESC) x WHERE ativo;
    IF candidates=1 THEN
      SELECT x.* INTO t FROM (SELECT DISTINCT ON (nome) * FROM tabelas_frete WHERE fornecedor_id=f AND inicio<=coalesce(n.data_emissao,current_date) AND (fim IS NULL OR fim>=coalesce(n.data_emissao,current_date)) ORDER BY nome,versao DESC,created_at DESC) x WHERE ativo LIMIT 1;
    END IF;
  END IF;
  SELECT d.km INTO km FROM distancias d WHERE lower(trim(d.cidade))=lower(trim(city)) AND upper(d.uf)=upper(destination_uf) ORDER BY atualizado_em DESC LIMIT 1;
  IF por_pallet THEN
    -- Pallet billing: quantity typed by the office times the pallet price; no table, tax or weight involved.
    st:='pre_calculado';
    mem:=jsonb_build_object('situacao',st,'metodo','pallet','pallets',pal.pallets,'valor_pallet',pal.valor_pallet,'base',round(pal.pallets*pal.valor_pallet,2),'total',round(pal.pallets*pal.valor_pallet,2),'ad_valorem',0,'tributos',0,'adicionais',0,
      'passos',jsonb_build_array(jsonb_build_object('nome',pal.pallets::text||' pallet(s) × '||pal.valor_pallet::text,'base',pal.valor_pallet,'valor',round(pal.pallets*pal.valor_pallet,2))));
  ELSIF t.id IS NULL THEN
    st:=CASE WHEN candidates>1 THEN 'calculo_pendente' ELSE 'sem_tabela' END;
    mem:=jsonb_build_object('situacao',st,'total',NULL,'erro',CASE WHEN candidates>1 THEN 'Selecione o contrato aplicável' ELSE 'Sem tabela ativa aplicável' END);
  ELSE
    regras:=private.freight_city_rules(private.freight_group_rules(t.regras,_nota,t.id),city,destination_uf);
    mem:=public.simular_frete(regras,peso,n.valor,km); st:=mem->>'situacao';
    IF dev>0 THEN
      mem0:=public.simular_frete(regras,peso_bruto,n.valor,km);
      mem:=mem||jsonb_build_object('total_original',(mem0->>'total')::numeric,'ajuste_devolucao',(mem->>'total')::numeric-(mem0->>'total')::numeric);
    END IF;
  END IF;
  IF dev>0 THEN mem:=mem||jsonb_build_object('peso_original',peso_bruto,'peso_devolvido',dev,'peso_liquido',peso); END IF;
  mem:=mem||jsonb_build_object('peso',peso,'valor_nf',n.valor,'origem','Teresina / PI','destino',city||' / '||coalesce(destination_uf,''),'fornecedor',n.fornecedor,'tabela',CASE WHEN por_pallet THEN 'Frete por pallet' ELSE t.nome END,'versao',t.versao,'data_referencia',coalesce(n.data_emissao,current_date),'distancia',km,'regras_aplicadas',regras);
  INSERT INTO calculos_frete(nota_id,tabela_id,situacao,total,memoria,motivo) VALUES(_nota,t.id,st,(mem->>'total')::numeric,mem,_motivo) RETURNING id INTO calc;
  billed:=EXISTS(SELECT 1 FROM comprovantes WHERE nota_id=_nota AND status='aprovado' AND tipo_documento='canhoto') OR EXISTS(SELECT 1 FROM entregas WHERE nota_id=_nota AND resultado='entregue' AND confirmada_escritorio);
  INSERT INTO financeiro(nota_fiscal_id,fornecedor_id,previsao,estado_frete) VALUES(_nota,f,NOT billed,st) ON CONFLICT(nota_fiscal_id) DO NOTHING;
  UPDATE financeiro SET fornecedor_id=f,previsao=NOT billed,calculo_id=calc,estado_frete=CASE WHEN st='pre_calculado' AND billed THEN 'aguardando_conferencia' ELSE st END,valor_base=coalesce((mem->>'base')::numeric,0),valor_ad_valorem=coalesce((mem->>'ad_valorem')::numeric,0),valor_tributos=coalesce((mem->>'tributos')::numeric,0),valor_taxa_extra=coalesce((mem->>'adicionais')::numeric,0),valor_frete=coalesce((mem->>'total')::numeric,0),distancia=km WHERE nota_fiscal_id=_nota;
  RETURN calc;
END $function$;

CREATE OR REPLACE FUNCTION public.definir_pallets_nota(_nota uuid, _pallets numeric, _valor_pallet numeric, _descarga numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f financeiro; old frete_pallets; num text; q numeric; v numeric; d numeric; total numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM cargas_entrada WHERE id=(SELECT carga_entrada_id FROM notas_fiscais WHERE id=_nota) FOR UPDATE;
  SELECT numero INTO num FROM notas_fiscais WHERE id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
  SELECT * INTO f FROM financeiro WHERE nota_fiscal_id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota sem registro financeiro'; END IF;
  IF f.estado_frete IN ('conferido','pronto_faturamento','faturado') THEN RAISE EXCEPTION 'Frete já conferido ou faturado: os pallets não podem mais ser alterados'; END IF;
  IF EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=f.id) THEN RAISE EXCEPTION 'Nota já enviada para cobrança: desfaça o envio para alterar'; END IF;
  IF coalesce(_pallets,0) < 0 OR coalesce(_valor_pallet,0) < 0 OR coalesce(_descarga,0) < 0 THEN RAISE EXCEPTION 'Informe valores válidos'; END IF;
  q := nullif(_pallets, 0); v := _valor_pallet; d := round(coalesce(_descarga,0), 2);
  IF q IS NOT NULL AND v IS NULL THEN RAISE EXCEPTION 'Informe o valor do pallet'; END IF;
  SELECT * INTO old FROM frete_pallets WHERE nota_id=_nota;
  INSERT INTO frete_pallets(nota_id,pallets,valor_pallet,descarga,atualizado_por,atualizado_em) VALUES(_nota,q,v,d,auth.uid(),now())
    ON CONFLICT(nota_id) DO UPDATE SET pallets=excluded.pallets, valor_pallet=excluded.valor_pallet, descarga=excluded.descarga, atualizado_por=excluded.atualizado_por, atualizado_em=excluded.atualizado_em;
  IF q IS DISTINCT FROM old.pallets OR (q IS NOT NULL AND v IS DISTINCT FROM old.valor_pallet) THEN
    PERFORM private.prepare_freight(_nota, CASE WHEN q IS NULL THEN 'Pallets removidos' ELSE format('Frete por pallet: %s pallet(s) × %s', q, v) END);
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
      VALUES('nota',_nota,'frete_por_pallet',CASE WHEN q IS NULL THEN format('Pallets da NF %s removidos', num) ELSE format('Frete da NF %s por pallet: %s pallet(s) × %s = %s', num, q, v, round(q*v,2)) END,auth.uid());
  END IF;
  SELECT valor_frete INTO total FROM financeiro WHERE id=f.id;
  RETURN total;
END $function$;

CREATE OR REPLACE FUNCTION public.definir_parametros_pallet(_fornecedor uuid, _valor_pallet numeric, _valor_carrada numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF coalesce(_valor_pallet,0) < 0 OR coalesce(_valor_carrada,0) < 0 THEN RAISE EXCEPTION 'Informe valores válidos'; END IF;
  UPDATE fornecedores SET valor_pallet=_valor_pallet, valor_carrada=_valor_carrada WHERE id=_fornecedor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fornecedor não encontrado'; END IF;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('fornecedor',_fornecedor,'parametros_pallet',format('Valor por pallet: %s · valor por carrada: %s', coalesce(_valor_pallet::text,'—'), coalesce(_valor_carrada::text,'—')),auth.uid());
END $function$;

CREATE OR REPLACE FUNCTION public.enviar_cobranca_pallet(_financeiros uuid[], _data date, _obs text, _carrada numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cid uuid; descarga numeric; carrada numeric; extras jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF coalesce(_carrada,0) < 0 THEN RAISE EXCEPTION 'Informe um valor válido para a carrada'; END IF;
  cid := public.enviar_cobranca(_financeiros, _data, _obs);
  SELECT coalesce(sum(p.descarga),0) INTO descarga FROM financeiro fi JOIN frete_pallets p ON p.nota_id=fi.nota_fiscal_id WHERE fi.id = ANY(_financeiros);
  carrada := round(coalesce(_carrada,0), 2);
  IF descarga > 0 THEN extras := extras || jsonb_build_array(jsonb_build_object('descricao','Descarga no cliente','valor',descarga)); END IF;
  IF carrada > 0 THEN extras := extras || jsonb_build_array(jsonb_build_object('descricao','Frete indústria → depósito','valor',carrada)); END IF;
  IF descarga + carrada > 0 THEN
    UPDATE cobrancas SET extras = extras, valor_total = valor_total + descarga + carrada WHERE id = cid;
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'extras',format('Valores extras da cobrança: descarga no cliente %s, frete indústria → depósito %s', descarga, carrada),auth.uid());
  END IF;
  RETURN cid;
END $function$;

REVOKE ALL ON FUNCTION public.definir_pallets_nota(uuid,numeric,numeric,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_pallets_nota(uuid,numeric,numeric,numeric) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.definir_parametros_pallet(uuid,numeric,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_parametros_pallet(uuid,numeric,numeric) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.enviar_cobranca_pallet(uuid[],date,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_pallet(uuid[],date,text,numeric) TO authenticated, service_role;