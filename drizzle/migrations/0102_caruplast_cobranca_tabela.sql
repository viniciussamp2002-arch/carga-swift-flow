CREATE OR REPLACE FUNCTION public.enviar_cobranca_caruplast(_financeiros uuid[], _data date, _obs text, _paletes integer, _paletes_madeira integer, _carretas integer, _trucks integer, _tocos integer, _total_esperado numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f record; forn uuid; cid uuid; nome text; forn_nome text; descarga numeric := 0; total numeric; v_extras jsonb := '[]'::jsonb; x record; n int := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF _financeiros IS NULL OR cardinality(_financeiros)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
  IF cardinality(_financeiros) <> (SELECT count(DISTINCT y) FROM unnest(_financeiros) y) THEN RAISE EXCEPTION 'Nota repetida'; END IF;
  IF _data IS NULL THEN RAISE EXCEPTION 'Informe a data de envio'; END IF;
  IF least(coalesce(_paletes,0),coalesce(_paletes_madeira,0),coalesce(_carretas,0),coalesce(_trucks,0),coalesce(_tocos,0)) < 0
     OR greatest(coalesce(_paletes,0),coalesce(_paletes_madeira,0),coalesce(_carretas,0),coalesce(_trucks,0),coalesce(_tocos,0)) > 9999 THEN
    RAISE EXCEPTION 'Informe quantidades válidas';
  END IF;
  FOR f IN SELECT fi.id, fi.fornecedor_id, fi.previsao, n.status nstatus, fo.cnpj, fo.nome fnome
             FROM financeiro fi JOIN notas_fiscais n ON n.id=fi.nota_fiscal_id LEFT JOIN fornecedores fo ON fo.id=fi.fornecedor_id
            WHERE fi.id = ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
    IF left(regexp_replace(coalesce(f.cnpj,''),'\D','','g'),8) <> '10174534' THEN RAISE EXCEPTION 'Esta cobrança é exclusiva da Caruplast'; END IF;
    IF f.nstatus <> 'entregue' OR f.previsao THEN RAISE EXCEPTION 'Somente notas com entrega confirmada podem ser cobradas'; END IF;
    IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN RAISE EXCEPTION 'Nota já incluída em outra cobrança'; END IF;
    IF n = 0 THEN forn := f.fornecedor_id; forn_nome := f.fnome;
    ELSIF forn IS DISTINCT FROM f.fornecedor_id THEN RAISE EXCEPTION 'Uma cobrança deve conter notas de um único fornecedor'; END IF;
    n := n + 1;
  END LOOP;
  IF n <> cardinality(_financeiros) THEN RAISE EXCEPTION 'Notas não encontradas'; END IF;
  SELECT coalesce(sum(round(coalesce(nf.peso,0) / 1000 * 40, 2)),0) INTO descarga FROM financeiro fi JOIN notas_fiscais nf ON nf.id=fi.nota_fiscal_id WHERE fi.id = ANY(_financeiros);
  total := descarga;
  FOR x IN SELECT * FROM (VALUES ('Paletização', coalesce(_paletes,0), 20::numeric, 1), ('Palete de madeira', coalesce(_paletes_madeira,0), 35::numeric, 2),
                                 ('Entrega capital — Carreta', coalesce(_carretas,0), 1450::numeric, 3), ('Entrega capital — Truck', coalesce(_trucks,0), 850::numeric, 4),
                                 ('Entrega capital — Toco', coalesce(_tocos,0), 700::numeric, 5)) AS t(descricao, qtd, unitario, ord) ORDER BY ord LOOP
    IF x.qtd > 0 THEN
      v_extras := v_extras || jsonb_build_array(jsonb_build_object('descricao', x.descricao, 'qtd', x.qtd, 'unitario', x.unitario, 'valor', x.qtd * x.unitario));
      total := total + x.qtd * x.unitario;
    END IF;
  END LOOP;
  total := round(total, 2);
  IF total <= 0 THEN RAISE EXCEPTION 'A cobrança está sem valor: confira o peso das notas, os paletes e os carros'; END IF;
  IF _total_esperado IS NULL OR round(_total_esperado, 2) <> total THEN RAISE EXCEPTION 'O total mudou (agora %). Atualize a tela e confira antes de enviar', total; END IF;
  SELECT coalesce(p.nome, p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
  INSERT INTO cobrancas(fornecedor_id,fornecedor_nome,enviada_em,valor_total,observacao,created_by,created_by_nome,extras)
    VALUES(forn,coalesce(forn_nome,'Sem fornecedor'),_data,total,coalesce(_obs,''),auth.uid(),nome,v_extras) RETURNING id INTO cid;
  INSERT INTO cobranca_itens(cobranca_id,financeiro_id,nota_id,valor)
    SELECT cid, fi.id, fi.nota_fiscal_id, round(coalesce(nf.peso,0) / 1000 * 40, 2) FROM financeiro fi JOIN notas_fiscais nf ON nf.id=fi.nota_fiscal_id WHERE fi.id=ANY(_financeiros);
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('cobranca',cid,'enviada',format('Cobrança Caruplast enviada: %s nota(s), descarga no depósito %s, total %s', n, descarga, total),auth.uid());
  RETURN cid;
END $function$;
REVOKE ALL ON FUNCTION public.enviar_cobranca_caruplast(uuid[],date,text,integer,integer,integer,integer,integer,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_caruplast(uuid[],date,text,integer,integer,integer,integer,integer,numeric) TO authenticated;