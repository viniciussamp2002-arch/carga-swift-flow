CREATE OR REPLACE FUNCTION public.romaneio_mover_notas(_notas uuid[], _destino uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); d romaneios; bloqueado text; fora text; c int; o record;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _notas IS NULL OR cardinality(_notas)=0 THEN RAISE EXCEPTION 'Selecione ao menos uma nota'; END IF;
  -- lock every romaneio involved, always in the same order
  PERFORM 1 FROM romaneios r WHERE r.id=_destino OR r.id IN (SELECT n.romaneio_id FROM notas_fiscais n WHERE n.id=ANY(_notas)) ORDER BY r.id FOR UPDATE;
  IF _destino IS NOT NULL THEN
    SELECT * INTO d FROM romaneios WHERE id=_destino;
    IF NOT FOUND THEN RAISE EXCEPTION 'Romaneio de destino não encontrado'; END IF;
    IF d.status<>'faturado' THEN RAISE EXCEPTION 'O romaneio % não aceita notas: está %', d.numero,
      CASE d.status WHEN 'preparacao' THEN 'em preparação (confirme o faturamento primeiro)' WHEN 'finalizado' THEN 'finalizado' ELSE 'cancelado' END; END IF;
  END IF;
  PERFORM 1 FROM notas_fiscais n WHERE n.id=ANY(_notas) ORDER BY n.id FOR UPDATE;
  SELECT n.numero INTO fora FROM notas_fiscais n WHERE n.id=ANY(_notas) AND n.origem<>'rancheiro' AND n.romaneio_id IS NULL LIMIT 1;
  IF fora IS NOT NULL THEN RAISE EXCEPTION 'A NF % não é do Rancheiro', fora; END IF;
  SELECT r.numero INTO bloqueado FROM notas_fiscais n JOIN romaneios r ON r.id=n.romaneio_id WHERE n.id=ANY(_notas) AND r.status<>'faturado' AND r.id IS DISTINCT FROM _destino LIMIT 1;
  IF bloqueado IS NOT NULL THEN RAISE EXCEPTION 'O romaneio % já foi finalizado: as notas dele não podem ser movidas', bloqueado; END IF;

  FOR o IN SELECT n.romaneio_id AS rid, r.numero, count(*) AS qtd, string_agg(n.numero, ', ' ORDER BY n.numero) AS nfs
             FROM notas_fiscais n LEFT JOIN romaneios r ON r.id=n.romaneio_id
            WHERE n.id=ANY(_notas) AND n.romaneio_id IS DISTINCT FROM _destino GROUP BY n.romaneio_id, r.numero LOOP
    IF o.rid IS NOT NULL THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',o.rid,'composicao',
        format('%s nota(s) retirada(s) do romaneio %s%s: NF %s', o.qtd, o.numero, CASE WHEN _destino IS NULL THEN '' ELSE ' e levada(s) para o romaneio '||d.numero END, o.nfs),uid);
    END IF;
    IF _destino IS NOT NULL THEN
      INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_destino,'composicao',
        format('%s nota(s) incluída(s) no romaneio %s%s: NF %s', o.qtd, d.numero, CASE WHEN o.rid IS NULL THEN '' ELSE ' (vinda(s) do romaneio '||o.numero||')' END, o.nfs),uid);
    END IF;
  END LOOP;

  UPDATE notas_fiscais SET romaneio_id=_destino WHERE id=ANY(_notas) AND romaneio_id IS DISTINCT FROM _destino;
  GET DIAGNOSTICS c = ROW_COUNT;
  -- the pedido follows its notes: destination romaneio, or whatever romaneio its other notes are still in
  UPDATE pedidos_fornecedor p SET romaneio_id=coalesce(_destino,
      (SELECT x.romaneio_id FROM pedido_notas pn JOIN notas_fiscais x ON x.id=pn.nota_id WHERE pn.pedido_id=p.id AND x.romaneio_id IS NOT NULL LIMIT 1))
   WHERE p.id IN (SELECT pn.pedido_id FROM pedido_notas pn WHERE pn.nota_id=ANY(_notas))
     AND p.romaneio_id IS DISTINCT FROM coalesce(_destino,
      (SELECT x.romaneio_id FROM pedido_notas pn JOIN notas_fiscais x ON x.id=pn.nota_id WHERE pn.pedido_id=p.id AND x.romaneio_id IS NOT NULL LIMIT 1));
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.romaneio_criar(_dados jsonb, _notas uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); rid uuid; num text:=btrim(coalesce(_dados->>'numero','')); _nome text;
        dt date:=coalesce(nullif(_dados->>'data','')::date,(now() AT TIME ZONE 'America/Fortaleza')::date);
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF num='' THEN RAISE EXCEPTION 'Informe o número do romaneio'; END IF;
  IF EXISTS(SELECT 1 FROM romaneios WHERE fornecedor='RANCHEIRO' AND numero=num AND status<>'cancelado') THEN RAISE EXCEPTION 'Já existe o romaneio %', num; END IF;
  SELECT coalesce(nullif(pr.nome,''),pr.email) INTO _nome FROM profiles pr WHERE pr.id=uid;
  INSERT INTO romaneios(numero,data,observacoes,status,faturado_em,faturado_por,faturado_por_nome,created_by,created_by_nome)
    VALUES(num,dt,btrim(coalesce(_dados->>'observacoes','')),'faturado',now(),uid,_nome,uid,_nome) RETURNING id INTO rid;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',rid,'criacao','Romaneio '||num||' criado sem importação de XML',uid);
  IF _notas IS NOT NULL AND cardinality(_notas)>0 THEN PERFORM public.romaneio_mover_notas(_notas, rid); END IF;
  RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION public.romaneio_editar(_id uuid, _dados jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios; num text:=btrim(coalesce(_dados->>'numero','')); dt date; obs text;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Romaneio não encontrado'; END IF;
  IF r.status NOT IN ('preparacao','faturado') THEN RAISE EXCEPTION 'Romaneio % não pode mais ser alterado', r.numero; END IF;
  IF num='' THEN RAISE EXCEPTION 'Informe o número do romaneio'; END IF;
  IF EXISTS(SELECT 1 FROM romaneios WHERE fornecedor=r.fornecedor AND numero=num AND status<>'cancelado' AND id<>_id) THEN RAISE EXCEPTION 'Já existe o romaneio %', num; END IF;
  dt:=coalesce(nullif(_dados->>'data','')::date, r.data); obs:=btrim(coalesce(_dados->>'observacoes', r.observacoes));
  IF num=r.numero AND dt=r.data AND obs=r.observacoes THEN RETURN; END IF;
  UPDATE romaneios SET numero=num, data=dt, observacoes=obs, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'edicao',
    concat_ws('; ', 'Romaneio '||r.numero||' alterado',
      CASE WHEN num<>r.numero THEN 'número: '||r.numero||' → '||num END,
      CASE WHEN dt<>r.data THEN 'data: '||to_char(r.data,'DD/MM/YYYY')||' → '||to_char(dt,'DD/MM/YYYY') END,
      CASE WHEN obs<>r.observacoes THEN 'observações alteradas' END),uid);
END $$;

-- cancelling also covers a billed romaneio that was left without notes
CREATE OR REPLACE FUNCTION public.romaneio_cancelar(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); r romaneios;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO r FROM romaneios WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Romaneio não encontrado'; END IF;
  IF r.status='faturado' THEN
    IF EXISTS(SELECT 1 FROM notas_fiscais WHERE romaneio_id=_id) THEN RAISE EXCEPTION 'O romaneio % ainda tem notas: mova ou retire as notas antes de excluir', r.numero; END IF;
  ELSIF r.status<>'preparacao' THEN RAISE EXCEPTION 'Somente romaneios em preparação ou sem notas podem ser excluídos'; END IF;
  UPDATE pedidos_fornecedor SET romaneio_id=NULL WHERE romaneio_id=_id;
  UPDATE romaneios SET status='cancelado', rascunho='{}'::jsonb, updated_at=now() WHERE id=_id;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('romaneio',_id,'cancelamento',
    CASE WHEN r.status='faturado' THEN 'Romaneio '||r.numero||' excluído (estava sem notas)' ELSE 'Romaneio '||r.numero||' cancelado antes do faturamento; pedidos liberados' END,uid);
END $$;

REVOKE ALL ON FUNCTION public.romaneio_mover_notas(uuid[], uuid), public.romaneio_criar(jsonb, uuid[]), public.romaneio_editar(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.romaneio_mover_notas(uuid[], uuid), public.romaneio_criar(jsonb, uuid[]), public.romaneio_editar(uuid, jsonb) TO authenticated, service_role;