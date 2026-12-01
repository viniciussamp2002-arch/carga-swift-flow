CREATE OR REPLACE FUNCTION public.romaneio_confirmar_faturamento(_id uuid, _disponivel boolean, _data_fisica date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios; notas jsonb; vinc jsonb; completos uuid[]; res jsonb:='{}'::jsonb; soltos int; total int; _nome text; outro text;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR r.status<>'preparacao' THEN RAISE EXCEPTION 'Romaneio não está em preparação'; END IF;
  notas:=coalesce(r.rascunho->'notas','[]'::jsonb); vinc:=coalesce(r.rascunho->'vinculos','[]'::jsonb);
  completos:=ARRAY(SELECT (e#>>'{}')::uuid FROM jsonb_array_elements(coalesce(r.rascunho->'completos','[]'::jsonb)) e);
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(vinc) v WHERE NOT EXISTS(SELECT 1 FROM pedidos_fornecedor p WHERE p.id=(v->>'pedido')::uuid AND p.romaneio_id=_id)) THEN
    RAISE EXCEPTION 'Há nota vinculada a pedido que não pertence a este romaneio'; END IF;
  IF jsonb_array_length(vinc)>0 THEN
    res:=public.faturar_pedidos(notas, vinc, completos, _disponivel, _data_fisica);
  END IF;
  SELECT x.numero INTO outro FROM notas_fiscais n JOIN pedido_notas pn ON pn.nota_id=n.id JOIN pedidos_fornecedor p ON p.id=pn.pedido_id JOIN romaneios x ON x.id=n.romaneio_id
   WHERE p.romaneio_id=_id AND n.romaneio_id<>_id LIMIT 1;
  IF outro IS NOT NULL THEN RAISE EXCEPTION 'Há nota fiscal que já pertence ao romaneio %', outro; END IF;
  UPDATE notas_fiscais n SET romaneio_id=_id WHERE n.romaneio_id IS NULL
    AND EXISTS(SELECT 1 FROM pedido_notas pn JOIN pedidos_fornecedor p ON p.id=pn.pedido_id WHERE pn.nota_id=n.id AND p.romaneio_id=_id);
  -- XMLs imported "grouped by client" keep their import group; only notes created by this confirmation are touched
  UPDATE notas_fiscais n SET grupo_importacao=(x->>'grupo_importacao')::uuid
    FROM jsonb_array_elements(notas) x
   WHERE n.chave_nfe=x->>'chave_nfe' AND n.romaneio_id=_id AND n.grupo_importacao IS NULL AND n.created_at>=now()
     AND coalesce(x->>'grupo_importacao','') ~ '^[0-9a-fA-F-]{36}$';
  SELECT count(*) INTO total FROM notas_fiscais WHERE romaneio_id=_id;
  IF total=0 THEN RAISE EXCEPTION 'Importe ao menos um XML e vincule-o a um pedido antes de confirmar o faturamento'; END IF;
  UPDATE pedidos_fornecedor p SET romaneio_id=NULL WHERE p.romaneio_id=_id AND NOT EXISTS(SELECT 1 FROM pedido_notas pn WHERE pn.pedido_id=p.id);
  GET DIAGNOSTICS soltos = ROW_COUNT;
  SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
  UPDATE romaneios SET status='faturado', rascunho='{}'::jsonb, faturado_em=now(), faturado_por=uid, faturado_por_nome=_nome, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'faturamento',
    format('Faturamento do romaneio %s confirmado: %s nota(s)%s', r.numero, total, CASE WHEN soltos>0 THEN format('; %s pedido(s) sem nota voltaram para Pedidos', soltos) ELSE '' END),uid);
  RETURN res || jsonb_build_object('notas',total,'pedidos_sem_nota',soltos);
END $$;