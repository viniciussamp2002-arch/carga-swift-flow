CREATE OR REPLACE FUNCTION private.fmt_brl(v numeric) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $fn$
 SELECT 'R$ '||translate(to_char(coalesce(v,0),'FM999,999,999,990.00'),',.','.,') $fn$;
REVOKE ALL ON FUNCTION private.fmt_brl(numeric) FROM PUBLIC, anon, authenticated;

-- One definition of what leaves with a note and what still blocks it: the confirmation preview and the deletion both read it.
CREATE OR REPLACE FUNCTION private.nota_exclusao_resumo(_nota uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' AS $fn$
DECLARE n public.notas_fiscais; avisos text[]:='{}'; bloqueios text[]:='{}'; q int; t text; v numeric; r record;
BEGIN
 SELECT * INTO n FROM public.notas_fiscais WHERE id=_nota;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF n.planejamento_id IS NOT NULL THEN
  SELECT p.numero INTO t FROM public.planejamentos p WHERE p.id=n.planejamento_id;
  avisos:=avisos||('sai do planejamento '||coalesce(t,''));
 END IF;
 IF n.romaneio_id IS NOT NULL THEN
  SELECT x.numero INTO t FROM public.romaneios x WHERE x.id=n.romaneio_id;
  avisos:=avisos||('sai do romaneio '||coalesce(t,''));
 END IF;
 IF n.carga_id IS NOT NULL THEN
  SELECT '#'||c.numero||' ('||CASE c.status::text WHEN 'separacao' THEN 'em separação' WHEN 'carregamento' THEN 'em carregamento' WHEN 'em_rota' THEN 'em rota' WHEN 'finalizada' THEN 'finalizada' ELSE c.status::text END
   ||CASE WHEN c.situacao<>'ativa' THEN ', '||c.situacao ELSE '' END||')' INTO t FROM public.cargas c WHERE c.id=n.carga_id;
  avisos:=avisos||('sai da carga '||coalesce(t,''));
 END IF;
 IF n.status::text='entregue' THEN avisos:=avisos||'já consta como entregue'::text;
 ELSIF n.status::text='devolvida' THEN avisos:=avisos||'consta como recusada na entrega'::text; END IF;
 SELECT count(*) INTO q FROM public.entregas WHERE nota_id=_nota;
 IF q>0 THEN avisos:=avisos||(q||' registro(s) de entrega excluído(s)'); END IF;
 SELECT count(*) INTO q FROM public.comprovantes WHERE nota_id=_nota OR nota_envio_id=_nota;
 IF q>0 THEN avisos:=avisos||(q||' canhoto(s) ou foto(s) do motorista excluído(s)'); END IF;
 SELECT count(*) INTO q FROM public.documento_vinculos WHERE nota_id=_nota;
 IF q>0 THEN avisos:=avisos||(q||' documento(s) complementar(es) deixa(m) de estar ligado(s) a ela'); END IF;
 SELECT count(*) INTO q FROM public.carga_retornos WHERE nota_id=_nota;
 IF q>0 THEN avisos:=avisos||(q||' registro(s) de retorno ou recusa excluído(s)'); END IF;
 IF EXISTS(SELECT 1 FROM public.agendamentos WHERE nota_id=_nota) THEN avisos:=avisos||'o agendamento é excluído'::text; END IF;
 FOR r IN SELECT pf.numero_pedido, EXISTS(SELECT 1 FROM public.pedido_notas o WHERE o.pedido_id=pf.id AND o.nota_id<>_nota) outras
   FROM public.pedido_notas pn JOIN public.pedidos_fornecedor pf ON pf.id=pn.pedido_id WHERE pn.nota_id=_nota ORDER BY pf.numero_pedido LOOP
  avisos:=avisos||CASE WHEN r.outras THEN 'deixa de estar ligada ao pedido '||r.numero_pedido ELSE 'o pedido '||r.numero_pedido||' volta a ficar disponível para faturar' END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.nota_refaturas WHERE nota_origem_id=_nota OR nota_nova_id=_nota) THEN avisos:=avisos||'o vínculo de refatura é excluído'::text; END IF;
 SELECT count(*) INTO q FROM public.frete_alteracoes_manuais WHERE nota_id=_nota;
 IF q>0 THEN avisos:=avisos||(q||' alteração(ões) manual(is) de frete excluída(s)'); END IF;
 SELECT sum(f.valor_frete) INTO v FROM public.financeiro f WHERE f.nota_fiscal_id=_nota AND NOT f.previsao;
 IF v IS NOT NULL THEN avisos:=avisos||('o frete de '||private.fmt_brl(v)||' sai do financeiro'); END IF;
 FOR r IN SELECT c.numero, c.situacao, c.valor_total, i.valor, i.ativo,
    coalesce((SELECT sum((e->>'valor')::numeric) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.extras)='array' THEN c.extras ELSE '[]'::jsonb END) e WHERE e->>'nota_id'=_nota::text),0) extra,
    coalesce((SELECT sum(p.valor) FROM public.cobranca_pagamentos p WHERE p.cobranca_id=c.id AND NOT p.estornado),0) pago
   FROM public.cobranca_itens i JOIN public.cobrancas c ON c.id=i.cobranca_id WHERE i.nota_id=_nota ORDER BY c.numero LOOP
  IF r.ativo AND r.situacao<>'cancelada' THEN
   avisos:=avisos||('sai da cobrança nº '||r.numero||' ('||r.situacao||'): o total passa de '||private.fmt_brl(r.valor_total)||' para '||private.fmt_brl(greatest(0,r.valor_total-r.valor-r.extra))
    ||CASE WHEN r.pago>0 THEN '; os pagamentos já registrados nela ('||private.fmt_brl(r.pago)||') são mantidos' ELSE '' END);
  ELSE avisos:=avisos||('sai do registro da cobrança nº '||r.numero||' (desfeita)'); END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.devolucoes WHERE nota_origem_id=_nota) THEN bloqueios:=bloqueios||'tem devolução registrada'::text; END IF;
 IF EXISTS(SELECT 1 FROM public.recibo_descarga_cliente_notas WHERE nota_id=_nota) THEN bloqueios:=bloqueios||'está em recibo de descarga no cliente'::text; END IF;
 IF EXISTS(SELECT 1 FROM public.relatorio_ocorrencia_vinculos x JOIN public.ocorrencias o ON o.id=x.ocorrencia_id WHERE o.nota_id=_nota) THEN bloqueios:=bloqueios||'tem ocorrência em relatório de ocorrências já emitido'::text; END IF;
 IF EXISTS(SELECT 1 FROM public.comprovantes WHERE nota_envio_id=_nota AND nota_id IS NOT NULL AND nota_id<>_nota) THEN bloqueios:=bloqueios||'tem foto de canhoto atribuída a outra nota'::text; END IF;
 RETURN jsonb_build_object('id',n.id,'numero',n.numero,'avisos',to_jsonb(avisos),'bloqueios',to_jsonb(bloqueios));
END $fn$;
REVOKE ALL ON FUNCTION private.nota_exclusao_resumo(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.previa_exclusao_notas_entrada(_carga uuid, _notas uuid[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(private.nota_exclusao_resumo(n.id) ORDER BY n.numero, n.id) FROM public.notas_fiscais n WHERE n.carga_entrada_id=_carga AND n.id=ANY(_notas)),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.previa_exclusao_notas_entrada(uuid,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.previa_exclusao_notas_entrada(uuid,uuid[]) TO authenticated, service_role;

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
 -- Office deletion: only inside excluir_notas_entrada, which validates, warns and audits before setting this flag.
 autorizada:=TG_OP='DELETE' AND coalesce(current_setting('transmerida.exclusao_nota_entrada',true)=oldj->>'id',false);
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_entrada_id')::uuid,(newj->>'carga_entrada_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao INTO state FROM public.cargas_entrada WHERE id=cid FOR UPDATE;
  IF state<>'ativa' AND NOT (TG_OP='UPDATE' AND state IN ('cancelada','arquivada') AND (oldj->>'recebida')::boolean AND (newj->>'recebida')::boolean AND oldj->>'carga_entrada_id'=newj->>'carga_entrada_id' AND oldj->>'recebida_em' IS NOT DISTINCT FROM newj->>'recebida_em' AND oldj->>'recebida_por' IS NOT DISTINCT FROM newj->>'recebida_por') THEN RAISE EXCEPTION 'Carga de entrada inativa: recebimento e vínculos preservados para consulta'; END IF;
 END LOOP;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_id')::uuid,(newj->>'carga_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao,status::text INTO state,load_status FROM public.cargas WHERE id=cid FOR UPDATE;
  -- Retorno/recusa: only inside retornar_nota_carga or recusar_nota_carga, which records the return row before releasing the note.
  retorno:=TG_OP='UPDATE' AND newj->>'status' IN ('disponivel','devolvida') AND current_setting('transmerida.retorno_nota',true)=oldj->>'id'
    AND EXISTS(SELECT 1 FROM public.carga_retornos r WHERE r.carga_id=cid AND r.nota_id=(oldj->>'id')::uuid);
  IF TG_OP='UPDATE' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND load_status IN ('em_rota','finalizada') AND NOT retorno THEN RAISE EXCEPTION 'Carga em rota ou finalizada: notas não podem ser removidas'; END IF;
  desfaz_cancelada:=TG_OP='UPDATE' AND state='cancelada' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND oldj->>'status' IN ('separacao','carregamento') AND newj->>'status'='disponivel' AND (newj-'carga_id'-'status'-'updated_at')=(oldj-'carga_id'-'status'-'updated_at');
  IF state<>'ativa' AND NOT desfaz_cancelada AND NOT autorizada THEN RAISE EXCEPTION 'Carga de saída inativa: notas preservadas para consulta'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN
  nid:=OLD.id;
  IF NOT autorizada AND (OLD.carga_id IS NOT NULL OR OLD.status::text NOT IN ('disponivel') OR EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.financeiro WHERE nota_fiscal_id=nid AND (NOT previsao OR comprovante_id IS NOT NULL OR entrega_id IS NOT NULL OR estado_frete IN ('conferido','pronto_faturamento','faturado'))) OR EXISTS(SELECT 1 FROM public.ocorrencias WHERE nota_id=nid)
   OR OLD.recebida_em IS NOT NULL OR (OLD.recebida AND OLD.carga_entrada_id IS NOT NULL) OR EXISTS(SELECT 1 FROM public.agendamentos WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=nid AND acao NOT IN ('criada','criacao','importacao')))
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
DECLARE c public.cargas_entrada; n public.notas_fiscais; cb public.cobrancas; motivo text; autor text; nid uuid; total int:=0; grupos uuid[]:='{}'; saidas uuid[]:='{}';
 r record; ci record; ocs int; resumo jsonb; avisos text; bloqueios text; extra numeric; novo numeric; pago numeric; restam int; fotos text; cid uuid; tot int; ent int; num int;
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
  -- Owner's decision: movement no longer blocks; it is listed to the user, required a reason and is written to the history.
  resumo:=private.nota_exclusao_resumo(nid);
  SELECT string_agg(x,'; ') INTO bloqueios FROM jsonb_array_elements_text(resumo->'bloqueios') x;
  SELECT string_agg(x,'; ') INTO avisos FROM jsonb_array_elements_text(resumo->'avisos') x;
  IF bloqueios IS NOT NULL THEN RAISE EXCEPTION 'NF %: %; não pode ser excluída', n.numero, bloqueios; END IF;
  SELECT count(*) INTO ocs FROM public.ocorrencias WHERE nota_id=nid;
  IF motivo='' AND (n.recebida OR ocs>0 OR avisos IS NOT NULL) THEN RAISE EXCEPTION 'Informe o motivo para excluir nota já recebida, com ocorrência ou com movimentação'; END IF;
  IF n.grupo_importacao IS NOT NULL THEN grupos:=grupos||n.grupo_importacao; END IF;
  IF n.carga_id IS NOT NULL THEN saidas:=saidas||n.carga_id; END IF;
  IF ocs>0 THEN
   -- Keep what each occurrence said on the inbound load's history before it leaves with the note.
   INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
    SELECT 'carga_entrada',_carga,'ocorrencia_excluida_com_nota',
     format('Ocorrência da NF %s excluída junto com a nota: %s%s%s%s — situação %s; registrada por %s em %s.%s',
      n.numero, o.tipo::text,
      CASE WHEN coalesce(o.produto_descricao,'')<>'' THEN ' — '||coalesce(o.produto_codigo,'')||' '||o.produto_descricao ELSE '' END,
      CASE WHEN o.quantidade IS NOT NULL THEN ' — '||o.quantidade||' '||coalesce(o.unidade,'') ELSE '' END,
      CASE WHEN btrim(o.descricao)<>'' THEN ' — '||btrim(o.descricao) ELSE '' END,
      CASE WHEN o.excluida_em IS NOT NULL THEN 'excluída' ELSE o.status::text END,
      coalesce(o.registrado_por_nome,'—'), to_char(o.data_ocorrencia AT TIME ZONE 'America/Fortaleza','DD/MM/YYYY HH24:MI'),
      CASE WHEN o.anexo_path IS NOT NULL OR cardinality(o.anexos_paths)>0 THEN ' Anexos: '||concat_ws(', ',o.anexo_path,nullif(array_to_string(o.anexos_paths,', '),'')) ELSE '' END),
     auth.uid()
    FROM public.ocorrencias o WHERE o.nota_id=nid ORDER BY o.data_ocorrencia,o.id;
   DELETE FROM public.ocorrencia_eventos WHERE nota_id=nid;
   DELETE FROM public.ocorrencias WHERE nota_id=nid;
  END IF;
  -- Sent charges: the note leaves the charge and the total drops; payments already received are never touched.
  FOR ci IN SELECT i.cobranca_id,i.financeiro_id,i.valor,i.ativo FROM public.cobranca_itens i WHERE i.nota_id=nid ORDER BY i.cobranca_id LOOP
   SELECT * INTO cb FROM public.cobrancas WHERE id=ci.cobranca_id FOR UPDATE;
   DELETE FROM public.cobranca_pagamento_itens WHERE cobranca_id=ci.cobranca_id AND financeiro_id=ci.financeiro_id;
   DELETE FROM public.cobranca_itens WHERE cobranca_id=ci.cobranca_id AND financeiro_id=ci.financeiro_id;
   IF ci.ativo AND cb.situacao<>'cancelada' THEN
    SELECT coalesce(sum((e->>'valor')::numeric),0) INTO extra FROM jsonb_array_elements(CASE WHEN jsonb_typeof(cb.extras)='array' THEN cb.extras ELSE '[]'::jsonb END) e WHERE e->>'nota_id'=nid::text;
    novo:=greatest(0,cb.valor_total-ci.valor-extra);
    SELECT coalesce(sum(p.valor),0) INTO pago FROM public.cobranca_pagamentos p WHERE p.cobranca_id=cb.id AND NOT p.estornado;
    SELECT count(*) INTO restam FROM public.cobranca_itens i WHERE i.cobranca_id=cb.id AND i.ativo;
    UPDATE public.cobrancas SET valor_total=novo,
      extras=CASE WHEN jsonb_typeof(cb.extras)='array' THEN coalesce((SELECT jsonb_agg(x.e ORDER BY x.ord) FROM jsonb_array_elements(cb.extras) WITH ORDINALITY x(e,ord) WHERE x.e->>'nota_id' IS DISTINCT FROM nid::text),'[]'::jsonb) ELSE cb.extras END,
      situacao=CASE WHEN restam=0 AND pago=0 THEN 'cancelada' WHEN cb.situacao='enviada' AND pago>0 AND novo<=pago THEN 'paga' ELSE cb.situacao END,
      cancelada_motivo=CASE WHEN restam=0 AND pago=0 THEN 'Todas as notas desta cobrança foram excluídas' ELSE cb.cancelada_motivo END,
      paga_em=CASE WHEN cb.situacao='enviada' AND pago>0 AND novo<=pago AND NOT (restam=0 AND pago=0) THEN (SELECT max(p.data_pagamento) FROM public.cobranca_pagamentos p WHERE p.cobranca_id=cb.id AND NOT p.estornado) ELSE cb.paga_em END
     WHERE id=cb.id;
    INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cb.id,'nota_excluida',
     format('NF %s excluída pela Carga de Entrada %s por %s: saiu da cobrança #%s e o total passou de %s para %s.%s%s%s',
      n.numero, c.numero_transporte, coalesce(autor,'usuário'), cb.numero, private.fmt_brl(cb.valor_total), private.fmt_brl(novo),
      CASE WHEN pago>0 THEN ' Pagamentos já registrados ('||private.fmt_brl(pago)||') foram mantidos.' ELSE '' END,
      CASE WHEN restam=0 AND pago=0 THEN ' A cobrança ficou sem notas e foi desfeita.' ELSE '' END,
      CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END), auth.uid());
   END IF;
  END LOOP;
  SELECT string_agg(p,', ') INTO fotos FROM (
   SELECT k.storage_path p FROM public.comprovantes k WHERE k.nota_id=nid OR k.nota_envio_id=nid
   UNION SELECT v.storage_path FROM public.canhoto_foto_versoes v JOIN public.comprovantes k ON k.id=v.comprovante_id WHERE k.nota_id=nid OR k.nota_envio_id=nid) s;
  DELETE FROM public.frete_alteracoes_manuais WHERE nota_id=nid;
  DELETE FROM public.documento_vinculos v WHERE v.nota_id=nid
   OR v.comprovante_id IN (SELECT k.id FROM public.comprovantes k WHERE k.nota_id=nid OR k.nota_envio_id=nid)
   OR v.entrega_id IN (SELECT e.id FROM public.entregas e WHERE e.nota_id=nid);
  DELETE FROM public.canhoto_foto_versoes v WHERE v.comprovante_id IN (SELECT k.id FROM public.comprovantes k WHERE k.nota_id=nid OR k.nota_envio_id=nid);
  DELETE FROM public.financeiro WHERE nota_fiscal_id=nid;
  DELETE FROM public.comprovantes WHERE nota_id=nid OR nota_envio_id=nid;
  DELETE FROM public.entregas WHERE nota_id=nid;
  DELETE FROM public.carga_retornos WHERE nota_id=nid;
  DELETE FROM public.nota_refaturas WHERE nota_origem_id=nid OR nota_nova_id=nid;
  -- Rancheiro order left without any note goes back to the orders waiting for invoicing.
  FOR r IN SELECT pn.pedido_id FROM public.pedido_notas pn WHERE pn.nota_id=nid ORDER BY pn.pedido_id LOOP
   PERFORM 1 FROM public.pedidos_fornecedor WHERE id=r.pedido_id FOR UPDATE;
   DELETE FROM public.pedido_notas WHERE pedido_id=r.pedido_id AND nota_id=nid;
   IF NOT EXISTS(SELECT 1 FROM public.pedido_notas o WHERE o.pedido_id=r.pedido_id) THEN
    PERFORM set_config('app.faturando','1',true);
    UPDATE public.pedidos_fornecedor SET status='disponivel', data_faturamento=NULL, faturado_em=NULL, faturado_por=NULL, faturado_por_nome=NULL, romaneio_id=NULL, planejamento_id=NULL, carga_id=NULL
     WHERE id=r.pedido_id AND status IN ('faturado','parcial');
    PERFORM set_config('app.faturando','',true);
   END IF;
  END LOOP;
  DELETE FROM public.documentos_cobranca_nota WHERE nota_id=nid;
  DELETE FROM public.notas_dff WHERE nota_id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada',nid::text,true);
  DELETE FROM public.notas_fiscais WHERE id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada','',true);
  INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
   VALUES('carga_entrada',_carga,'nota_excluida',
    format('NF %s%s de %s (%s kg, R$ %s) excluída da carga de entrada %s por %s%s%s.%s%s%s',
     n.numero, CASE WHEN coalesce(n.chave_nfe,'')<>'' THEN ' (chave '||n.chave_nfe||')' ELSE '' END, n.cliente, n.peso, n.valor,
     c.numero_transporte, coalesce(autor,'usuário'),
     CASE WHEN n.recebida THEN ', já recebida' ELSE ', ainda não recebida' END,
     CASE WHEN ocs>0 THEN ', com '||ocs||' ocorrência(s) excluída(s) junto' ELSE '' END,
     CASE WHEN avisos IS NOT NULL THEN ' Excluído junto: '||avisos||'.' ELSE '' END,
     CASE WHEN fotos IS NOT NULL THEN ' Fotos que estavam ligadas: '||fotos||'.' ELSE '' END,
     CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END), auth.uid());
  IF n.carga_id IS NOT NULL THEN
   INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('carga',n.carga_id,'nota_excluida',format('NF %s de %s excluída pela Carga de Entrada %s por %s e retirada desta carga.%s',
     n.numero, n.cliente, c.numero_transporte, coalesce(autor,'usuário'), CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END), auth.uid());
  END IF;
  total:=total+1;
 END LOOP;
 DELETE FROM public.documentos_transporte t WHERE NOT EXISTS(SELECT 1 FROM public.documentos_cobranca_nota x WHERE x.documento_id=t.id);
 -- A load on the road whose remaining notes are all delivered closes, as it would after the last delivery.
 FOR cid IN SELECT DISTINCT v FROM unnest(saidas) v ORDER BY v LOOP
  SELECT k.numero INTO num FROM public.cargas k WHERE k.id=cid AND k.situacao='ativa' AND k.status='em_rota' FOR UPDATE;
  IF FOUND THEN
   SELECT count(*), count(*) FILTER (WHERE x.status='entregue') INTO tot, ent FROM public.notas_fiscais x WHERE x.carga_id=cid;
   IF tot>0 AND ent=tot THEN
    UPDATE public.cargas SET status='finalizada', data_finalizacao=coalesce(data_finalizacao,clock_timestamp()) WHERE id=cid;
    INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
     VALUES('carga',cid,'finalizacao_automatica',format('Carga #%s finalizada automaticamente: %s de %s notas entregues após exclusão de nota.',num,ent,tot),auth.uid());
   END IF;
  END IF;
 END LOOP;
 -- The fixed charge of a group has one owner note: reprice what is left of each affected group, except freight already closed or sent for charging.
 FOR r IN SELECT s.id FROM public.notas_fiscais s WHERE s.grupo_importacao=ANY(grupos)
   AND NOT EXISTS(SELECT 1 FROM public.financeiro f WHERE f.nota_fiscal_id=s.id AND (f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM public.cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo)))
   ORDER BY s.carga_entrada_id,s.id LOOP
  PERFORM private.prepare_freight(r.id,'Atualização do adicional fixo único do agrupamento após exclusão de nota');
 END LOOP;
 RETURN total;
END $function$;

REVOKE ALL ON FUNCTION public.excluir_notas_entrada(uuid,uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_notas_entrada(uuid,uuid[],text) TO authenticated, service_role;