CREATE OR REPLACE FUNCTION private.prepare_freight(_nota uuid, _motivo text DEFAULT ''::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n notas_fiscais; f uuid; t tabelas_frete; km numeric; mem jsonb; mem0 jsonb; calc uuid; st text; regras jsonb; candidates int; city text; destination_uf text; peso numeric; peso_bruto numeric; dev numeric:=0; desconta boolean; billed boolean; pal frete_pallets; por_pallet boolean;
BEGIN
  PERFORM 1 FROM cargas_entrada WHERE id=(SELECT carga_entrada_id FROM notas_fiscais WHERE id=_nota) FOR UPDATE;
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
  IF EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=_nota AND estado_frete IN ('conferido','pronto_faturamento','faturado')) THEN RAISE EXCEPTION 'Frete fechado: recálculo bloqueado'; END IF;
  SELECT id, desconta_devolucao_frete INTO f, desconta FROM fornecedores WHERE cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g');
  IF regexp_replace(coalesce(n.cnpj_emissor,'') ,'\D','','g') = '15084386000134' THEN RETURN private.prepare_banzeiro_freight(_nota,_motivo); END IF;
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