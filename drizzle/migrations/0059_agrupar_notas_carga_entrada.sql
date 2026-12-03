CREATE OR REPLACE FUNCTION public.agrupar_notas_entrada(_carga uuid, _notas uuid[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE uid uuid:=auth.uid(); sit text; num text; qtd int; dests int; semdoc int; gid uuid; grupos uuid[]; nfs text; c int;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _notas IS NULL OR (SELECT count(DISTINCT v) FROM unnest(_notas) v)<2 THEN RAISE EXCEPTION 'Selecione ao menos duas notas para agrupar'; END IF;
  SELECT situacao, numero_transporte INTO sit, num FROM cargas_entrada WHERE id=_carga FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga de entrada não encontrada'; END IF;
  IF sit<>'ativa' THEN RAISE EXCEPTION 'Carga de entrada inativa: o agrupamento não pode ser alterado'; END IF;
  PERFORM 1 FROM notas_fiscais WHERE carga_entrada_id=_carga ORDER BY id FOR UPDATE;
  SELECT count(*), count(DISTINCT regexp_replace(coalesce(cnpj_destinatario,''),'\D','','g')),
         count(*) FILTER (WHERE regexp_replace(coalesce(cnpj_destinatario,''),'\D','','g')=''),
         array_agg(DISTINCT grupo_importacao) FILTER (WHERE grupo_importacao IS NOT NULL),
         string_agg(numero, ', ' ORDER BY numero)
    INTO qtd, dests, semdoc, grupos, nfs
    FROM notas_fiscais WHERE id=ANY(_notas) AND carga_entrada_id=_carga;
  IF qtd<>(SELECT count(DISTINCT v) FROM unnest(_notas) v) THEN RAISE EXCEPTION 'Há notas selecionadas que não pertencem a esta carga'; END IF;
  IF semdoc>0 THEN RAISE EXCEPTION 'Nota sem CNPJ/CPF do destinatário não pode ser agrupada'; END IF;
  IF dests>1 THEN RAISE EXCEPTION 'Só é possível agrupar notas do mesmo cliente (mesmo CNPJ/CPF)'; END IF;
  -- one existing group among the selection: the others join it; otherwise a fresh group
  gid := CASE WHEN cardinality(grupos)=1 THEN grupos[1] ELSE gen_random_uuid() END;
  UPDATE notas_fiscais SET grupo_importacao=gid WHERE id=ANY(_notas) AND grupo_importacao IS DISTINCT FROM gid;
  GET DIAGNOSTICS c = ROW_COUNT;
  -- a group left with a single note is no longer a group
  UPDATE notas_fiscais n SET grupo_importacao=NULL
   WHERE n.carga_entrada_id=_carga AND n.grupo_importacao=ANY(grupos) AND n.grupo_importacao<>gid
     AND (SELECT count(*) FROM notas_fiscais x WHERE x.grupo_importacao=n.grupo_importacao)<2;
  IF c>0 THEN
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('carga_entrada',_carga,'importacao',format('Notas agrupadas na carga %s: NF %s', num, nfs),uid);
  END IF;
  RETURN gid;
END $fn$;

CREATE OR REPLACE FUNCTION public.desagrupar_notas_entrada(_carga uuid, _notas uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE uid uuid:=auth.uid(); sit text; num text; grupos uuid[]; nfs text; c int;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  IF _notas IS NULL OR cardinality(_notas)=0 THEN RAISE EXCEPTION 'Selecione ao menos uma nota'; END IF;
  SELECT situacao, numero_transporte INTO sit, num FROM cargas_entrada WHERE id=_carga FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carga de entrada não encontrada'; END IF;
  IF sit<>'ativa' THEN RAISE EXCEPTION 'Carga de entrada inativa: o agrupamento não pode ser alterado'; END IF;
  PERFORM 1 FROM notas_fiscais WHERE carga_entrada_id=_carga ORDER BY id FOR UPDATE;
  SELECT array_agg(DISTINCT grupo_importacao), string_agg(numero, ', ' ORDER BY numero) INTO grupos, nfs
    FROM notas_fiscais WHERE id=ANY(_notas) AND carga_entrada_id=_carga AND grupo_importacao IS NOT NULL;
  UPDATE notas_fiscais SET grupo_importacao=NULL WHERE id=ANY(_notas) AND carga_entrada_id=_carga AND grupo_importacao IS NOT NULL;
  GET DIAGNOSTICS c = ROW_COUNT;
  UPDATE notas_fiscais n SET grupo_importacao=NULL
   WHERE n.carga_entrada_id=_carga AND n.grupo_importacao=ANY(grupos)
     AND (SELECT count(*) FROM notas_fiscais x WHERE x.grupo_importacao=n.grupo_importacao)<2;
  IF c>0 THEN
    INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('carga_entrada',_carga,'importacao',format('Notas desagrupadas na carga %s: NF %s', num, nfs),uid);
  END IF;
  RETURN c;
END $fn$;

CREATE OR REPLACE FUNCTION public.agrupar_notas_entrada_por_cliente(_carga uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE uid uuid:=auth.uid(); r record; c int:=0;
BEGIN
  IF uid IS NULL OR NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  FOR r IN SELECT array_agg(s.id) AS ids FROM (
             SELECT id, grupo_importacao, regexp_replace(coalesce(cnpj_destinatario,''),'\D','','g') AS doc
               FROM notas_fiscais WHERE carga_entrada_id=_carga) s
            WHERE s.doc<>'' GROUP BY s.doc
           HAVING count(*)>1 AND (count(DISTINCT s.grupo_importacao)<>1 OR count(s.grupo_importacao)<>count(*)) LOOP
    PERFORM public.agrupar_notas_entrada(_carga, r.ids);
    c := c + 1;
  END LOOP;
  RETURN c;
END $fn$;

REVOKE ALL ON FUNCTION public.agrupar_notas_entrada(uuid, uuid[]), public.desagrupar_notas_entrada(uuid, uuid[]), public.agrupar_notas_entrada_por_cliente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agrupar_notas_entrada(uuid, uuid[]), public.desagrupar_notas_entrada(uuid, uuid[]), public.agrupar_notas_entrada_por_cliente(uuid) TO authenticated, service_role;