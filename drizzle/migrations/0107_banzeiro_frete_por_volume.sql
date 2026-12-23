ALTER TABLE public.fornecedores ADD COLUMN valor_volume numeric(12,2) CHECK(valor_volume >= 0);
UPDATE public.fornecedores SET valor_volume=2 WHERE cnpj='15084386000134';
CREATE FUNCTION private.prepare_banzeiro_freight(_nota uuid,_motivo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n notas_fiscais; fi financeiro; price numeric; total numeric; calc uuid; mem jsonb; billed boolean; st text;
BEGIN
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
 SELECT * INTO fi FROM financeiro WHERE nota_fiscal_id=_nota FOR UPDATE;
 IF fi.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=fi.id AND ativo) THEN RAISE EXCEPTION 'Nota já enviada ou frete fechado: alteração bloqueada'; END IF;
 SELECT valor_volume INTO price FROM fornecedores WHERE cnpj='15084386000134';
 total:=CASE WHEN n.volumes IS NULL OR n.volumes<0 OR price IS NULL THEN NULL ELSE round(n.volumes*price,2) END;
 st:=CASE WHEN total IS NULL THEN 'calculo_pendente' ELSE 'pre_calculado' END;
 mem:=jsonb_build_object('situacao',st,'metodo','volume','volumes',n.volumes,'valor_volume',price,'base',total,'total',total,'ad_valorem',0,'tributos',0,'adicionais',0,'peso',n.peso,'valor_nf',n.valor,'fornecedor',n.fornecedor,'tabela','Frete por volume','erro',CASE WHEN total IS NULL THEN 'Quantidade de volumes ou preço não informado' ELSE NULL END,'passos',jsonb_build_array(jsonb_build_object('nome',coalesce(n.volumes::text,'—')||' volume(s) × '||price::text,'base',price,'valor',total)));
 INSERT INTO calculos_frete(nota_id,situacao,total,memoria,motivo) VALUES(_nota,st,total,mem,_motivo) RETURNING id INTO calc;
 billed:=EXISTS(SELECT 1 FROM comprovantes WHERE nota_id=_nota AND status='aprovado' AND tipo_documento='canhoto') OR EXISTS(SELECT 1 FROM entregas WHERE nota_id=_nota AND resultado='entregue' AND confirmada_escritorio);
 INSERT INTO financeiro(nota_fiscal_id,fornecedor_id,previsao,estado_frete) SELECT _nota,id,NOT billed,st FROM fornecedores WHERE cnpj='15084386000134' ON CONFLICT(nota_fiscal_id) DO NOTHING;
 UPDATE financeiro SET calculo_id=calc,previsao=NOT billed,estado_frete=CASE WHEN st='pre_calculado' AND billed THEN 'aguardando_conferencia' ELSE st END,valor_base=coalesce(total,0),valor_ad_valorem=0,valor_tributos=0,valor_taxa_extra=0,valor_frete=coalesce(total,0),distancia=NULL WHERE nota_fiscal_id=_nota;
 RETURN calc;
END $$;
REVOKE ALL ON FUNCTION private.prepare_banzeiro_freight(uuid,text) FROM PUBLIC,anon,authenticated;
DO $$ DECLARE def text; marker text := '  city:=coalesce(nullif(n.destino_entrega_cidade,'||quote_literal('')||'),n.cidade);'; BEGIN
 def:=pg_get_functiondef('private.prepare_freight(uuid,text)'::regprocedure);
 IF position(marker IN def)=0 THEN RAISE EXCEPTION 'Ponto de integração do frete não encontrado'; END IF;
 def:=replace(def,marker,'  IF regexp_replace(coalesce(n.cnpj_emissor,'''') ,''\D'','''',''g'') = ''15084386000134'' THEN RETURN private.prepare_banzeiro_freight(_nota,_motivo); END IF;'||E'\n'||marker);
 EXECUTE def;
END $$;
CREATE FUNCTION public.aplicar_frete_banzeiro(_financeiros uuid[],_valor_volume numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; fo uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF _valor_volume IS NULL OR _valor_volume::text IN ('NaN','Infinity','-Infinity') OR _valor_volume<0 OR _valor_volume>999999 OR round(_valor_volume,2)<>_valor_volume THEN RAISE EXCEPTION 'Informe um valor por volume válido, com até duas casas decimais'; END IF;
 IF coalesce(cardinality(_financeiros),0)=0 OR cardinality(_financeiros)<>(SELECT count(DISTINCT id) FROM financeiro WHERE id=ANY(_financeiros)) THEN RAISE EXCEPTION 'Selecione notas válidas, sem repetição'; END IF;
 SELECT id INTO fo FROM fornecedores WHERE cnpj='15084386000134' FOR UPDATE;
 PERFORM 1 FROM cargas_entrada WHERE id IN (SELECT n.carga_entrada_id FROM notas_fiscais n JOIN financeiro f ON f.nota_fiscal_id=n.id WHERE f.id=ANY(_financeiros)) ORDER BY id FOR UPDATE;
 PERFORM 1 FROM notas_fiscais WHERE id IN (SELECT nota_fiscal_id FROM financeiro WHERE id=ANY(_financeiros)) ORDER BY id FOR UPDATE;
 FOR r IN SELECT * FROM financeiro WHERE id=ANY(_financeiros) ORDER BY id FOR UPDATE LOOP
 IF r.fornecedor_id IS DISTINCT FROM fo OR r.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=r.id AND ativo) THEN RAISE EXCEPTION 'Selecione apenas notas da Banzeiro ainda não enviadas e não fechadas'; END IF;
 END LOOP;
 UPDATE fornecedores SET valor_volume=_valor_volume WHERE id=fo;
 FOR r IN SELECT nota_fiscal_id FROM financeiro WHERE id=ANY(_financeiros) ORDER BY nota_fiscal_id LOOP
 PERFORM private.prepare_freight(r.nota_fiscal_id,'Preço por volume aplicado pelo escritório');
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',r.nota_fiscal_id,'frete_por_volume',format('Banzeiro: valor por volume %s',_valor_volume),auth.uid());
 END LOOP;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('fornecedor',fo,'frete_por_volume',format('Valor por volume: %s',_valor_volume),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.aplicar_frete_banzeiro(uuid[],numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.aplicar_frete_banzeiro(uuid[],numeric) TO authenticated;
DO $$ DECLARE r record; BEGIN FOR r IN SELECT fi.nota_fiscal_id FROM financeiro fi JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fo.cnpj='15084386000134' AND fi.estado_frete NOT IN ('conferido','pronto_faturamento','faturado') AND NOT EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=fi.id AND ativo) ORDER BY fi.nota_fiscal_id LOOP PERFORM private.prepare_freight(r.nota_fiscal_id,'Regra Banzeiro: R$ 2 por volume'); END LOOP; END $$;