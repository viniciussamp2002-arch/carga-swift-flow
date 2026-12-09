CREATE OR REPLACE FUNCTION public.tg_preserve_documented_note()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 -- Explicit office deletion: excluir_notas_entrada validates and audits before setting this flag.
 IF current_setting('transmerida.exclusao_nota_entrada',true)=OLD.id::text THEN RETURN OLD; END IF;
 IF OLD.carga_entrada_id IS NOT NULL AND (EXISTS(SELECT 1 FROM public.checklists_recebimento WHERE carga_entrada_id=OLD.carga_entrada_id) OR EXISTS(SELECT 1 FROM public.documentos_recebimento WHERE carga_entrada_id=OLD.carga_entrada_id) OR EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=OLD.carga_entrada_id AND acao NOT IN ('criada','criacao','importacao'))) THEN RAISE EXCEPTION 'Nota vinculada a documentos ou histórico da carga: exclusão bloqueada'; END IF;
 RETURN OLD;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_note_load_preservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE nid uuid; cid uuid; state text; load_status text; oldj jsonb; newj jsonb; desfaz_cancelada boolean; retorno boolean; autorizada boolean;
BEGIN
 IF TG_OP<>'INSERT' THEN oldj:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newj:=to_jsonb(NEW); END IF;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_entrada_id')::uuid,(newj->>'carga_entrada_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao INTO state FROM public.cargas_entrada WHERE id=cid FOR UPDATE;
  IF state<>'ativa' AND NOT (TG_OP='UPDATE' AND state IN ('cancelada','arquivada') AND (oldj->>'recebida')::boolean AND (newj->>'recebida')::boolean AND oldj->>'carga_entrada_id'=newj->>'carga_entrada_id' AND oldj->>'recebida_em' IS NOT DISTINCT FROM newj->>'recebida_em' AND oldj->>'recebida_por' IS NOT DISTINCT FROM newj->>'recebida_por') THEN RAISE EXCEPTION 'Carga de entrada inativa: recebimento e vínculos preservados para consulta'; END IF;
 END LOOP;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_id')::uuid,(newj->>'carga_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao,status::text INTO state,load_status FROM public.cargas WHERE id=cid FOR UPDATE;
  -- Retorno: only inside retornar_nota_carga, which records the return row before releasing the note.
  retorno:=TG_OP='UPDATE' AND newj->>'status'='disponivel' AND current_setting('transmerida.retorno_nota',true)=oldj->>'id'
    AND EXISTS(SELECT 1 FROM public.carga_retornos r WHERE r.carga_id=cid AND r.nota_id=(oldj->>'id')::uuid);
  IF TG_OP='UPDATE' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND load_status IN ('em_rota','finalizada') AND NOT retorno THEN RAISE EXCEPTION 'Carga em rota ou finalizada: notas não podem ser removidas'; END IF;
  desfaz_cancelada:=TG_OP='UPDATE' AND state='cancelada' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND oldj->>'status' IN ('separacao','carregamento') AND newj->>'status'='disponivel' AND (newj-'carga_id'-'status'-'updated_at')=(oldj-'carga_id'-'status'-'updated_at');
  IF state<>'ativa' AND NOT desfaz_cancelada THEN RAISE EXCEPTION 'Carga de saída inativa: notas preservadas para consulta'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN
  nid:=OLD.id;
  -- Office deletion of a received note: only inside excluir_notas_entrada; downstream movement still blocks.
  autorizada:=coalesce(current_setting('transmerida.exclusao_nota_entrada',true)=nid::text,false);
  IF OLD.carga_id IS NOT NULL OR OLD.status::text NOT IN ('disponivel') OR EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.financeiro WHERE nota_fiscal_id=nid AND (NOT previsao OR comprovante_id IS NOT NULL OR entrega_id IS NOT NULL OR estado_frete IN ('conferido','pronto_faturamento','faturado'))) OR EXISTS(SELECT 1 FROM public.ocorrencias WHERE nota_id=nid)
   OR (NOT autorizada AND (OLD.recebida_em IS NOT NULL OR (OLD.recebida AND OLD.carga_entrada_id IS NOT NULL) OR EXISTS(SELECT 1 FROM public.agendamentos WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=nid AND acao NOT IN ('criada','criacao','importacao'))))
  THEN RAISE EXCEPTION 'Nota com movimentação ou vínculos: exclusão bloqueada para preservar o histórico'; END IF;
  RETURN OLD;
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.excluir_notas_entrada(_carga uuid, _notas uuid[], _motivo text DEFAULT ''::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.cargas_entrada; n public.notas_fiscais; motivo text; autor text; nid uuid; total int:=0; grupos uuid[]:='{}'; r record;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 motivo:=btrim(coalesce(_motivo,''));
 IF coalesce(cardinality(_notas),0)=0 THEN RAISE EXCEPTION 'Selecione ao menos uma nota'; END IF;
 SELECT * INTO c FROM public.cargas_entrada WHERE id=_carga FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Carga de entrada não encontrada'; END IF;
 IF c.situacao<>'ativa' THEN RAISE EXCEPTION 'Carga de entrada inativa: notas preservadas para consulta'; END IF;
 SELECT coalesce(nullif(p.nome,''),p.email) INTO autor FROM public.profiles p WHERE p.id=auth.uid();
 FOR nid IN SELECT DISTINCT v FROM unnest(_notas) v ORDER BY v LOOP
  SELECT * INTO n FROM public.notas_fiscais WHERE id=nid AND carga_entrada_id=_carga FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seleção desatualizada: uma das notas não pertence mais a esta carga'; END IF;
  IF n.recebida AND motivo='' THEN RAISE EXCEPTION 'Informe o motivo para excluir nota já recebida'; END IF;
  IF n.carga_id IS NOT NULL OR n.status::text<>'disponivel' THEN RAISE EXCEPTION 'NF %: já está em carga de saída ou teve entrega; não pode ser excluída', n.numero; END IF;
  IF n.planejamento_id IS NOT NULL THEN RAISE EXCEPTION 'NF %: está em um planejamento; retire do planejamento antes de excluir', n.numero; END IF;
  IF n.romaneio_id IS NOT NULL THEN RAISE EXCEPTION 'NF %: está em um romaneio; retire do romaneio antes de excluir', n.numero; END IF;
  IF EXISTS(SELECT 1 FROM public.ocorrencias WHERE nota_id=nid) THEN RAISE EXCEPTION 'NF %: tem ocorrência registrada; o histórico de ocorrências é preservado', n.numero; END IF;
  IF EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.comprovantes WHERE nota_id=nid OR nota_envio_id=nid)
   OR EXISTS(SELECT 1 FROM public.documento_vinculos WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.devolucoes WHERE nota_origem_id=nid)
   OR EXISTS(SELECT 1 FROM public.carga_retornos WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.pedido_notas WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.recibo_descarga_cliente_notas WHERE nota_id=nid)
  THEN RAISE EXCEPTION 'NF %: já tem entrega, canhoto, devolução, retorno, pedido ou recibo vinculado; não pode ser excluída', n.numero; END IF;
  IF EXISTS(SELECT 1 FROM public.cobranca_itens WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.frete_alteracoes_manuais WHERE nota_id=nid)
   OR EXISTS(SELECT 1 FROM public.financeiro f WHERE f.nota_fiscal_id=nid AND (NOT f.previsao OR f.comprovante_id IS NOT NULL OR f.entrega_id IS NOT NULL OR f.estado_frete IN ('conferido','pronto_faturamento','faturado')))
  THEN RAISE EXCEPTION 'NF %: tem frete fechado, cobrado ou alterado manualmente; não pode ser excluída', n.numero; END IF;
  IF n.grupo_importacao IS NOT NULL AND EXISTS(SELECT 1 FROM public.notas_fiscais s JOIN public.financeiro f ON f.nota_fiscal_id=s.id
    WHERE s.grupo_importacao=n.grupo_importacao AND s.id<>nid AND NOT (s.id=ANY(_notas))
     AND (f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM public.cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo)))
  THEN RAISE EXCEPTION 'NF %: outra nota do mesmo agrupamento já tem frete conferido, faturado ou em cobrança', n.numero; END IF;
  IF n.grupo_importacao IS NOT NULL THEN grupos:=grupos||n.grupo_importacao; END IF;
  DELETE FROM public.documentos_cobranca_nota WHERE nota_id=nid;
  DELETE FROM public.notas_dff WHERE nota_id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada',nid::text,true);
  DELETE FROM public.notas_fiscais WHERE id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada','',true);
  INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
   VALUES('carga_entrada',_carga,'nota_excluida',
    format('NF %s%s de %s (%s kg, R$ %s) excluída da carga de entrada %s por %s%s.%s',
     n.numero, CASE WHEN coalesce(n.chave_nfe,'')<>'' THEN ' (chave '||n.chave_nfe||')' ELSE '' END, n.cliente, n.peso, n.valor,
     c.numero_transporte, coalesce(autor,'usuário'),
     CASE WHEN n.recebida THEN ', já recebida' ELSE ', ainda não recebida' END,
     CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END), auth.uid());
  total:=total+1;
 END LOOP;
 DELETE FROM public.documentos_transporte t WHERE NOT EXISTS(SELECT 1 FROM public.documentos_cobranca_nota x WHERE x.documento_id=t.id);
 -- The fixed charge of a group has one owner note: reprice what is left of each affected group.
 FOR r IN SELECT s.id FROM public.notas_fiscais s WHERE s.grupo_importacao=ANY(grupos) ORDER BY s.carga_entrada_id,s.id LOOP
  PERFORM private.prepare_freight(r.id,'Atualização do adicional fixo único do agrupamento após exclusão de nota');
 END LOOP;
 RETURN total;
END $function$;

REVOKE ALL ON FUNCTION public.excluir_notas_entrada(uuid,uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_notas_entrada(uuid,uuid[],text) TO authenticated, service_role;