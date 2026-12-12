CREATE OR REPLACE FUNCTION public.excluir_notas_entrada(_carga uuid, _notas uuid[], _motivo text DEFAULT ''::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.cargas_entrada; n public.notas_fiscais; motivo text; autor text; nid uuid; total int:=0; grupos uuid[]:='{}'; r record; ocs int;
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
  -- Occurrences leave with the note (owner's request); an issued occurrence report keeps its note.
  SELECT count(*) INTO ocs FROM public.ocorrencias WHERE nota_id=nid;
  IF ocs>0 AND motivo='' THEN RAISE EXCEPTION 'Informe o motivo para excluir nota com ocorrência'; END IF;
  IF EXISTS(SELECT 1 FROM public.relatorio_ocorrencia_vinculos v JOIN public.ocorrencias o ON o.id=v.ocorrencia_id WHERE o.nota_id=nid)
  THEN RAISE EXCEPTION 'NF %: tem ocorrência em relatório de ocorrências já emitido; não pode ser excluída', n.numero; END IF;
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
  DELETE FROM public.documentos_cobranca_nota WHERE nota_id=nid;
  DELETE FROM public.notas_dff WHERE nota_id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada',nid::text,true);
  DELETE FROM public.notas_fiscais WHERE id=nid;
  PERFORM set_config('transmerida.exclusao_nota_entrada','',true);
  INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
   VALUES('carga_entrada',_carga,'nota_excluida',
    format('NF %s%s de %s (%s kg, R$ %s) excluída da carga de entrada %s por %s%s%s.%s',
     n.numero, CASE WHEN coalesce(n.chave_nfe,'')<>'' THEN ' (chave '||n.chave_nfe||')' ELSE '' END, n.cliente, n.peso, n.valor,
     c.numero_transporte, coalesce(autor,'usuário'),
     CASE WHEN n.recebida THEN ', já recebida' ELSE ', ainda não recebida' END,
     CASE WHEN ocs>0 THEN ', com '||ocs||' ocorrência(s) excluída(s) junto' ELSE '' END,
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