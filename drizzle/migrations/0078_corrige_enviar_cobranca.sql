CREATE OR REPLACE FUNCTION public.enviar_cobranca(_financeiros uuid[], _data date, _obs text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f record; forn uuid; forn_nome text; total numeric := 0; cid uuid; first boolean := true; nome text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  IF _financeiros IS NULL OR cardinality(_financeiros)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
  IF _data IS NULL THEN RAISE EXCEPTION 'Informe a data de envio'; END IF;
  FOR f IN SELECT fi.*, n.status nstatus, n.fornecedor nforn, cf.total ctotal FROM financeiro fi JOIN notas_fiscais n ON n.id=fi.nota_fiscal_id LEFT JOIN calculos_frete cf ON cf.id=fi.calculo_id WHERE fi.id = ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
    IF f.nstatus <> 'entregue' OR f.previsao THEN RAISE EXCEPTION 'Somente notas com entrega confirmada podem ser cobradas'; END IF;
    IF f.ctotal IS NULL THEN RAISE EXCEPTION 'Há nota com cálculo de frete pendente'; END IF;
    IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN RAISE EXCEPTION 'Nota já incluída em outra cobrança'; END IF;
    IF first THEN forn := f.fornecedor_id; forn_nome := f.nforn; first := false;
    ELSIF forn IS DISTINCT FROM f.fornecedor_id THEN RAISE EXCEPTION 'Uma cobrança deve conter notas de um único fornecedor'; END IF;
    total := total + f.valor_frete;
  END LOOP;
  IF first THEN RAISE EXCEPTION 'Notas não encontradas'; END IF;
  IF cardinality(_financeiros) <> (SELECT count(DISTINCT x) FROM unnest(_financeiros) x) THEN RAISE EXCEPTION 'Nota repetida'; END IF;
  SELECT coalesce(p.nome, p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
  forn_nome := coalesce((SELECT fo.nome FROM fornecedores fo WHERE fo.id=forn), forn_nome);
  INSERT INTO cobrancas(fornecedor_id,fornecedor_nome,enviada_em,valor_total,observacao,created_by,created_by_nome)
    VALUES(forn,coalesce(forn_nome,'Sem fornecedor'),_data,round(total,2),coalesce(_obs,''),auth.uid(),nome) RETURNING id INTO cid;
  INSERT INTO cobranca_itens(cobranca_id,financeiro_id,nota_id,valor) SELECT cid, fi.id, fi.nota_fiscal_id, fi.valor_frete FROM financeiro fi WHERE fi.id=ANY(_financeiros);
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'enviada',format('Cobrança enviada: %s nota(s), %s', cardinality(_financeiros), round(total,2)),auth.uid());
  RETURN cid;
END $function$;